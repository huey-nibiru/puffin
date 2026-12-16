import Anthropic from "@anthropic-ai/sdk";
import { and, asc, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { customerContextEmails, customerContexts, emails } from "@/db/schema";
import {
	asShopifySnapshot,
	buildContextComparison,
	normalizeCounts,
	type ShopifyContextSnapshot,
} from "./compare";
import { lookupAndStoreShopifySnapshot } from "./load";

const PORTRAIT_LIMIT = 8;

const PORTRAIT_TOOL: Anthropic.Tool = {
	name: "submit_portrait",
	description: "Submit a short portrait of one customer.",
	input_schema: {
		type: "object",
		properties: {
			kind: {
				type: "string",
				description: "About eight words naming what kind of customer this is.",
			},
			summary: {
				type: "string",
				description: "Two or three sentences an agent can read before replying.",
			},
			habits: {
				type: "array",
				items: { type: "string" },
				minItems: 3,
				maxItems: 5,
				description: "Three to five plain habit strings. No nested detail.",
			},
			comparison: {
				type: "string",
				description:
					"One sentence or one short paragraph, at most four sentences, contrasting Shopify buying habits with the email history. Do not repeat the summary. Omit if Shopify facts are missing.",
			},
		},
		required: ["kind", "summary", "habits"],
	},
};

/**
 * At most eight portraits, sequential, one call per customer.
 * People recorded in this process go first, then the oldest stale rows.
 * A failed call bumps updated_at and leaves kind, summary, and stale alone.
 */
export async function refreshCustomerPortraits(priority: string[]): Promise<void> {
	const queue = await portraitQueue(priority);
	for (const email of queue) {
		try {
			await writeCustomerPortrait(email);
		} catch (error) {
			console.error("Customer portrait failed:", email, error);
			try {
				await db
					.update(customerContexts)
					.set({ updatedAt: new Date() })
					.where(eq(customerContexts.email, email));
			} catch (bumpError) {
				console.error("Customer portrait queue bump failed:", email, bumpError);
			}
		}
	}
}

async function portraitQueue(priority: string[]): Promise<string[]> {
	const wanted: string[] = [];
	const seen = new Set<string>();
	for (const email of priority) {
		const key = email.trim().toLowerCase();
		if (!key || seen.has(key)) continue;
		seen.add(key);
		wanted.push(key);
	}

	const queue: string[] = [];
	if (wanted.length > 0) {
		const rows = await db
			.select({
				email: customerContexts.email,
				stale: customerContexts.stale,
			})
			.from(customerContexts)
			.where(inArray(customerContexts.email, wanted));
		const stale = new Set(rows.filter((row) => row.stale).map((row) => row.email));
		for (const email of wanted) {
			if (queue.length >= PORTRAIT_LIMIT) break;
			if (!stale.has(email)) continue;
			queue.push(email);
		}
	}

	if (queue.length >= PORTRAIT_LIMIT) return queue;

	const rest = await db
		.select({ email: customerContexts.email })
		.from(customerContexts)
		.where(
			queue.length
				? and(
						eq(customerContexts.stale, true),
						notInArray(customerContexts.email, queue),
					)
				: eq(customerContexts.stale, true),
		)
		.orderBy(asc(customerContexts.updatedAt), asc(customerContexts.email))
		.limit(PORTRAIT_LIMIT - queue.length);

	for (const row of rest) queue.push(row.email);
	return queue;
}

async function writeCustomerPortrait(email: string): Promise<void> {
	const [row] = await db
		.select()
		.from(customerContexts)
		.where(eq(customerContexts.email, email))
		.limit(1);
	if (!row?.stale) return;

	const counts = normalizeCounts(row.countsByType);
	let snapshot = asShopifySnapshot(row.shopifySnapshot);
	if (!snapshot) {
		snapshot = await lookupAndStoreShopifySnapshot(email);
	}

	const [subjects, followUps] = await Promise.all([
		recentSubjects(email),
		followUpCount(email),
	]);

	const portrait = await requestPortrait({
		counts,
		emailCount: row.emailCount,
		followUps,
		subjects,
		snapshot,
	});

	const comparison =
		portrait.comparison?.trim() || buildContextComparison(counts, snapshot);

	await db
		.update(customerContexts)
		.set({
			kind: clip(portrait.kind, 200),
			summary: clip(portrait.summary, 2000),
			habits: portrait.habits,
			comparison: clip(comparison, 2000),
			portraitUpdatedAt: new Date(),
			stale: false,
		})
		.where(eq(customerContexts.email, email));
}

async function recentSubjects(email: string): Promise<string[]> {
	const rows = await db
		.select({ subject: emails.subject })
		.from(customerContextEmails)
		.innerJoin(emails, eq(emails.id, customerContextEmails.emailId))
		.where(eq(customerContextEmails.customerEmail, email))
		.orderBy(desc(customerContextEmails.receivedAt))
		.limit(8);

	return rows
		.map((row) => row.subject?.replace(/\s+/g, " ").trim() ?? "")
		.filter(Boolean)
		.map((subject) => clip(subject, 140));
}

async function followUpCount(email: string): Promise<number> {
	const [row] = await db
		.select({ count: sql<number>`cast(count(*) as int)` })
		.from(customerContextEmails)
		.where(
			and(
				eq(customerContextEmails.customerEmail, email),
				eq(customerContextEmails.followUp, true),
			),
		);
	return Number(row?.count ?? 0) || 0;
}

async function requestPortrait(input: {
	counts: Record<string, number>;
	emailCount: number;
	followUps: number;
	subjects: string[];
	snapshot: ShopifyContextSnapshot | null;
}): Promise<{ kind: string; summary: string; habits: string[]; comparison: string | null }> {
	const anthropic = new Anthropic();
	const shopify = shopifyFacts(input.snapshot);
	let response: Anthropic.Message;
	try {
		response = await anthropic.messages.create({
			model: "claude-sonnet-5",
			max_tokens: 1024,
			thinking: { type: "disabled" },
			system: [
				"You write a short portrait of one customer for a support agent.",
				"Use only the email counts, recent subjects, and Shopify facts in the user message.",
				"Do not invent orders, spend, names, or events that are not in those facts.",
				"kind is about eight words.",
				"summary is two or three sentences.",
				"habits is three to five plain strings drawn from the counts, subjects, or Shopify facts.",
				"comparison is one sentence or one short paragraph, at most four sentences.",
				"comparison contrasts Shopify buying habits with the email history and does not repeat the summary.",
				"If shopify is null, omit comparison. Do not invent a purchase history.",
				"If shopify.matched is false, the comparison should say there is no purchase history.",
			].join("\n"),
			tools: [PORTRAIT_TOOL],
			tool_choice: { type: "tool", name: "submit_portrait" },
			messages: [
				{
					role: "user",
					content: JSON.stringify({
						emailCount: input.emailCount,
						countsByType: input.counts,
						followUps: input.followUps,
						recentSubjects: input.subjects,
						shopify,
					}),
				},
			],
		});
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new Error(`Portrait request failed: ${detail}`);
	}

	const toolUse = response.content.find(
		(block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
	);
	if (!toolUse) throw new Error("Portrait did not return a tool_use block");

	const body = toolUse.input as Record<string, unknown>;
	const kind = typeof body.kind === "string" ? body.kind.trim() : "";
	const summary = typeof body.summary === "string" ? body.summary.trim() : "";
	if (!kind || !summary) throw new Error("Portrait omitted kind or summary");

	const habits = Array.isArray(body.habits)
		? body.habits
				.filter((item): item is string => typeof item === "string")
				.map((item) => item.replace(/\s+/g, " ").trim())
				.filter(Boolean)
				.slice(0, 5)
		: [];

	const comparison =
		typeof body.comparison === "string" && body.comparison.trim()
			? body.comparison.trim()
			: null;

	return { kind, summary, habits, comparison };
}

function shopifyFacts(snapshot: ShopifyContextSnapshot | null) {
	if (!snapshot) return null;
	if (!snapshot.matched) return { matched: false };
	return {
		matched: true,
		orders: snapshot.orders,
		lifetimeSpend: snapshot.lifetimeSpend,
		currencyCode: snapshot.currencyCode,
		rfmGroup: snapshot.rfmGroup,
		subscriberStatus: snapshot.subscriberStatus,
		recentOrders: snapshot.recentOrders,
	};
}

function clip(value: string, max: number): string {
	const trimmed = value.replace(/\s+/g, " ").trim();
	if (trimmed.length <= max) return trimmed;
	return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}
