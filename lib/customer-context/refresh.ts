import Anthropic, { APIError } from "@anthropic-ai/sdk";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { customerContextEmails, customerContexts, emails } from "@/db/schema";
import { contextTypeLabel } from "./labels";
import { shopifyEmailComparison } from "./comparison";
import {
	backfillMissingCustomerContextEmails,
	takePendingPortraitCustomers,
} from "./record";
import { loadShopifySnapshot } from "./shopify-profile";
import {
	type CustomerContextShopifySnapshot,
} from "./snapshot";

const anthropic = new Anthropic();
const PORTRAIT_LIMIT = 8;
const RECENT_EMAIL_LIMIT = 12;

const PORTRAIT_TOOL: Anthropic.Tool = {
	name: "submit_customer_context",
	description:
		"Submit a short portrait of what kind of customer this person is, based only on the email counts and Shopify facts provided.",
	input_schema: {
		type: "object",
		properties: {
			kind: {
				type: "string",
				description:
					"A short label, about eight words, for what kind of customer they are. Example: Loyal subscriber, mostly shipping questions.",
			},
			summary: {
				type: "string",
				description:
					"Two or three sentences on how they buy from the store and how they write in. Use only the facts given.",
			},
			habits: {
				type: "array",
				items: { type: "string" },
				description:
					"Three to five short lines about buying and email habits. Each line is one plain string.",
			},
			comparison: {
				type: "string",
				description:
					"One sentence or one short paragraph that compares Shopify buying habits with email history. Name the contrast, such as ordering often but rarely writing in, writing in more than they buy, or follow-ups on one issue against a light order history. At most four sentences. Do not repeat the summary.",
			},
		},
		required: ["kind", "summary", "habits", "comparison"],
	},
};

export async function refreshCustomerContextPortraits(): Promise<{
	refreshed: number;
	failed: number;
}> {
	await backfillMissingCustomerContextEmails();

	const priority = takePendingPortraitCustomers();
	const staleRows = await db
		.select({ email: customerContexts.email })
		.from(customerContexts)
		.where(eq(customerContexts.stale, true))
		.orderBy(asc(customerContexts.updatedAt))
		.limit(64);

	const queue: string[] = [];
	const seen = new Set<string>();
	for (const email of [...priority, ...staleRows.map((row) => row.email)]) {
		if (queue.length >= PORTRAIT_LIMIT) break;
		if (!email || seen.has(email)) continue;
		seen.add(email);
		queue.push(email);
	}

	let refreshed = 0;
	let failed = 0;
	for (const email of queue) {
		try {
			const wrote = await refreshOnePortrait(email);
			if (wrote) refreshed++;
		} catch (error) {
			failed++;
			console.error(`[customer-context] portrait failed for ${email}:`, error);
			await db
				.update(customerContexts)
				.set({ updatedAt: new Date() })
				.where(eq(customerContexts.email, email))
				.catch((updateError) => {
					console.error(
						`[customer-context] could not defer ${email}:`,
						updateError,
					);
				});
		}
	}

	if (queue.length > 0) {
		console.log(
			`[customer-context] refreshed ${refreshed} portraits, ${failed} failed`,
		);
	}
	return { refreshed, failed };
}

async function refreshOnePortrait(customerEmail: string): Promise<boolean> {
	const [context] = await db
		.select()
		.from(customerContexts)
		.where(eq(customerContexts.email, customerEmail))
		.limit(1);
	if (!context || context.emailCount < 1) return false;

	const [recent, followUpRows, shopify] = await Promise.all([
		db
			.select({
				subject: emails.subject,
				emailType: customerContextEmails.emailType,
				followUp: customerContextEmails.followUp,
				receivedAt: customerContextEmails.receivedAt,
			})
			.from(customerContextEmails)
			.innerJoin(emails, eq(emails.id, customerContextEmails.emailId))
			.where(eq(customerContextEmails.customerEmail, customerEmail))
			.orderBy(desc(customerContextEmails.receivedAt))
			.limit(RECENT_EMAIL_LIMIT),
		db
			.select({
				count: sql<number>`count(*)::int`,
			})
			.from(customerContextEmails)
			.where(
				sql`${customerContextEmails.customerEmail} = ${customerEmail} AND ${customerContextEmails.followUp} = true`,
			),
		loadShopifySnapshot(customerEmail),
	]);

	const counts = readCounts(context.countsByType);
	const followUpCount = followUpRows[0]?.count ?? 0;
	const portrait = await writePortrait({
		email: customerEmail,
		emailCount: context.emailCount,
		counts,
		followUpCount,
		firstEmailAt: context.firstEmailAt,
		lastEmailAt: context.lastEmailAt,
		recent,
		shopify,
	});

	await db
		.update(customerContexts)
		.set({
			kind: portrait.kind,
			summary: portrait.summary,
			comparison: portrait.comparison,
			habits: portrait.habits,
			shopifySnapshot: shopify as unknown as Record<string, unknown>,
			portraitUpdatedAt: new Date(),
			stale: false,
			updatedAt: new Date(),
		})
		.where(eq(customerContexts.email, customerEmail));
	return true;
}

async function writePortrait(input: {
	email: string;
	emailCount: number;
	counts: Record<string, number>;
	followUpCount: number;
	firstEmailAt: Date | null;
	lastEmailAt: Date | null;
	recent: {
		subject: string | null;
		emailType: string;
		followUp: boolean;
		receivedAt: Date;
	}[];
	shopify: CustomerContextShopifySnapshot;
}): Promise<{ kind: string; summary: string; habits: string[]; comparison: string }> {
	const breakdown = Object.entries(input.counts)
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.map(([type, count]) => ({
			type: contextTypeLabel(type),
			count,
		}));

	let response: Anthropic.Message;
	try {
		response = await anthropic.messages.create({
			model: "claude-sonnet-5",
			max_tokens: 1024,
			thinking: { type: "disabled" },
			system: [
				"You write a short customer portrait for a Nooly support agent.",
				"Nooly is a direct-to-consumer coffee syrup brand.",
				"Use only the email counts, recent subjects, and Shopify facts in the message.",
				"Do not invent orders, refunds, spend, or motives that are not in those facts.",
				"kind is a short label of about eight words for what kind of customer they are.",
				"summary is two or three sentences on how they buy and how they write in.",
				"habits is three to five short lines, returned as an array of plain strings.",
				"comparison is one sentence or one short paragraph that sets Shopify buying habits next to email history and names the contrast. Do not repeat the summary. At most four sentences.",
				"If Shopify has no matching customer, say so instead of guessing their purchase history.",
			].join(" "),
			tools: [PORTRAIT_TOOL],
			tool_choice: { type: "tool", name: "submit_customer_context" },
			messages: [
				{
					role: "user",
					content: JSON.stringify(
						{
							email: input.email,
							emailCount: input.emailCount,
							followUpCount: input.followUpCount,
							firstEmailAt: input.firstEmailAt?.toISOString() ?? null,
							lastEmailAt: input.lastEmailAt?.toISOString() ?? null,
							countsByType: breakdown,
							recentEmails: input.recent.map((email) => ({
								receivedAt: email.receivedAt.toISOString(),
								type: contextTypeLabel(email.emailType),
								followUp: email.followUp,
								subject: email.subject?.trim().slice(0, 140) || null,
							})),
								shopify: input.shopify.found
								? {
										orderCount: input.shopify.orderCount,
										lifetimeSpend: input.shopify.lifetimeSpend,
										currencyCode: input.shopify.currencyCode,
										refundRate: input.shopify.refundRate,
										refundRateMeaning:
											"Share of lifetime spend that was refunded, from 0 to 1. Null when there is no spend.",
										rfmGroup: input.shopify.rfmGroup,
										predictedSpend: input.shopify.predictedSpend,
										subscriberStatus: input.shopify.subscriberStatus,
										customerSince: input.shopify.customerSince,
									}
								: null,
						},
						null,
						2,
					),
				},
			],
		});
	} catch (error) {
		const detail =
			error instanceof APIError
				? JSON.stringify(error.error)
				: error instanceof Error
					? error.message
					: String(error);
		throw new Error(`Customer context request failed: ${detail}`);
	}

	const toolUse = response.content.find(
		(block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
	);
	if (!toolUse) throw new Error("Customer context did not return a tool_use block");

	const body = toolUse.input as {
		kind?: unknown;
		summary?: unknown;
		habits?: unknown;
		comparison?: unknown;
	};
	const kind = clipText(body.kind, 120);
	const summary = clipText(body.summary, 800);
	const habits = readPortraitHabits(body.habits);
	const comparison =
		clipText(body.comparison, 900) ??
		shopifyEmailComparison({
			emailCount: input.emailCount,
			countsByType: Object.entries(input.counts)
				.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
				.map(([type, count]) => ({
					label: contextTypeLabel(type),
					count,
				})),
			followUpCount: input.followUpCount,
			shopify: input.shopify.found
				? {
						orderCount: input.shopify.orderCount,
						lifetimeSpend: input.shopify.lifetimeSpend,
						currencyCode: input.shopify.currencyCode,
						rfmGroup: input.shopify.rfmGroup,
						subscriberStatus: input.shopify.subscriberStatus,
					}
				: null,
			shopifyChecked: true,
		});
	if (!kind || !summary) {
		throw new Error("Customer context portrait was empty");
	}
	return { kind, summary, habits, comparison };
}

function readPortraitHabits(value: unknown): string[] {
	const items = Array.isArray(value)
		? value
		: typeof value === "string"
			? value.split(/\n+|•/)
			: [];
	return items
		.map((item) => {
			if (typeof item === "string") return clipText(item, 180);
			if (!item || typeof item !== "object") return null;
			const record = item as Record<string, unknown>;
			return clipText(
				record.text ?? record.habit ?? record.line ?? record.description,
				180,
			);
		})
		.filter((habit): habit is string => Boolean(habit))
		.slice(0, 5);
}

function readCounts(value: unknown): Record<string, number> {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {};
	const counts: Record<string, number> = {};
	for (const [type, count] of Object.entries(value)) {
		if (typeof count === "number" && Number.isFinite(count) && count > 0) {
			counts[type] = count;
		}
	}
	return counts;
}

function clipText(value: unknown, max: number): string | null {
	if (typeof value !== "string") return null;
	const text = value.trim().replace(/\s+/g, " ");
	if (!text) return null;
	return text.length > max ? text.slice(0, max).trim() : text;
}
