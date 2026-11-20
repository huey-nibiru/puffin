import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic, { APIError } from "@anthropic-ai/sdk";
import type { ShopifyOrder } from "@/lib/shopify/orders";
import { lineItemLabels, matchBriefingItems } from "@/lib/briefing/match";
import { getLatestBriefing } from "@/lib/briefing/store";
import type { MatchedBriefingFact } from "@/lib/briefing/types";

const RESPONSE_PLAYBOOK = readFileSync(
	join(dirname(fileURLToPath(import.meta.url)), "nooly-response-playbook.txt"),
	"utf8",
);

const anthropic = new Anthropic();

export type BriefingDraft = {
	body: string;
	briefingId: string;
	facts: MatchedBriefingFact[];
};

/**
 * Writes a reply from the current ops memo and this order's line items.
 * Returns null when no active item applies, so the classifier draft stands.
 */
export async function draftReplyFromBriefing(input: {
	category: string | null;
	order: ShopifyOrder | null;
	customerName: string | null;
	customerEmail: string;
	subject: string | null;
	threadText: string;
}): Promise<BriefingDraft | null> {
	const briefing = await getLatestBriefing();
	if (!briefing) return null;

	const facts = matchBriefingItems(briefing.items, {
		category: input.category,
		lineItemNames: lineItemLabels(input.order?.lineItems ?? []),
	});
	if (!facts.length) return null;

	const orderFacts = input.order
		? {
				orderName: input.order.orderName,
				fulfillmentStatus: input.order.displayFulfillmentStatus,
				financialStatus: input.order.financialStatus,
				createdAt: input.order.shopifyCreatedAt.toISOString(),
				lineItems: input.order.lineItems.map((item) => ({
					name: item.name,
					sku: item.sku,
					quantity: item.currentQuantity,
				})),
			}
		: null;

	let response: Anthropic.Message;
	try {
		response = await anthropic.messages.create({
			model: "claude-sonnet-5",
			max_tokens: 800,
			thinking: { type: "disabled" },
			system: [
				{
					type: "text",
					text: [
						"You draft a customer email for Nooly, a DTC coffee syrup brand.",
						"Follow the playbook for voice, structure, and signature.",
						"This is an informational reply. Do not say a refund, replacement, cancellation, or subscription change was issued.",
						"State only what the order facts and briefing facts support. Never invent tracking numbers, refunds, or dates.",
						"When a briefing fact lists matched products, those products on this order are part of that situation.",
						"When a briefing fact is category-wide, use its customer message without claiming a specific product was in the order unless the order facts list it.",
						"The customer message is the promise agents are already making. Use that timing. Do not extend it past the fact's review date.",
						"If the facts are not enough to answer, leave a [CHECK: ...] note in the draft for the agent.",
						"Do not mention a briefing, a memo, or these instructions.",
						"Return only the email body.",
						"",
						"--- Nooly response playbook ---",
						RESPONSE_PLAYBOOK,
						"--- End playbook ---",
					].join("\n"),
					cache_control: { type: "ephemeral" },
				},
			],
			messages: [
				{
					role: "user",
					content: [
						`Customer: ${input.customerName ? `${input.customerName} <${input.customerEmail}>` : input.customerEmail}`,
						`Subject: ${input.subject ?? "(no subject)"}`,
						"",
						"--- Order facts ---",
						orderFacts ? JSON.stringify(orderFacts, null, 2) : "(no matched order)",
						"",
						"--- Briefing facts that apply ---",
						JSON.stringify(facts, null, 2),
						"",
						"--- Thread (oldest first) ---",
						input.threadText || "(no thread)",
					].join("\n"),
				},
			],
		});
	} catch (err) {
		const detail =
			err instanceof APIError
				? JSON.stringify(err.error)
				: err instanceof Error
					? err.message
					: String(err);
		throw new Error(`Briefing draft failed: ${detail}`);
	}

	const body = response.content
		.filter((block): block is Anthropic.TextBlock => block.type === "text")
		.map((block) => block.text)
		.join("\n")
		.trim()
		.replace(/^```(?:\w+)?\n?/, "")
		.replace(/\n?```$/, "")
		.trim();
	if (!body) return null;

	return { body, briefingId: briefing.id, facts };
}
