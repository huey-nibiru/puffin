import Anthropic, { APIError } from "@anthropic-ai/sdk";
import type { ShopifyOrder } from "@/lib/shopify/orders";
import { emailBodyForTriage } from "./email-body";

const anthropic = new Anthropic();

const MATCH_TOOL: Anthropic.Tool = {
	name: "submit_order_match",
	description:
		"Pick the Shopify order this customer message is about, or omit the id if none of the listed orders fit.",
	input_schema: {
		type: "object",
		properties: {
			matched_order_id: {
				type: "string",
				description:
					"The id of the order from the provided list. Omit if none of the orders fit. Never invent an id that wasn't in the list.",
			},
			order_match_confidence: {
				type: "number",
				description: "0.0-1.0. Omit if matched_order_id is omitted.",
			},
			reasoning: {
				type: "string",
				description:
					"One or two sentences on why this order was chosen or why none fit.",
			},
		},
		required: ["reasoning"],
	},
};

export type TicketOrderMatch = {
	orderId: string | null;
	confidence: number | null;
	reasoning: string | null;
};

export type TicketOrderMatchMessage = {
	fromEmail: string;
	fromName?: string | null;
	subject: string | null;
	bodyText: string | null;
	bodyHtml?: string | null;
	receivedAt: Date;
};

/** Keep a model-picked id only when it is one of the real candidate orders. */
export function pickMatchedOrderId(
	candidateIds: Iterable<string>,
	matchedOrderId: unknown,
): string | null {
	const ids = candidateIds instanceof Set ? candidateIds : new Set(candidateIds);
	return typeof matchedOrderId === "string" && ids.has(matchedOrderId)
		? matchedOrderId
		: null;
}

export function clampMatchConfidence(value: unknown): number | null {
	if (typeof value !== "number" || !Number.isFinite(value)) return null;
	return Math.min(1, Math.max(0, value));
}

/**
 * Ask Anthropic which order in the customer's history the conversation is about.
 * The model may only return an id from `orders`. Failures return no match.
 */
export async function matchTicketOrderFromHistory(input: {
	customerEmail: string;
	customerName?: string | null;
	messages: TicketOrderMatchMessage[];
	orders: ShopifyOrder[];
}): Promise<TicketOrderMatch> {
	if (input.orders.length === 0) {
		return { orderId: null, confidence: null, reasoning: null };
	}

	const candidateIds = new Set(input.orders.map((order) => order.shopifyOrderId));
	const threadText = input.messages
		.map((message) => {
			const who = `${message.fromEmail}${message.fromName ? ` (${message.fromName})` : ""}`;
			const body =
				emailBodyForTriage(message.bodyText, message.bodyHtml) ||
				"(no body text)";
			return [
				`[${message.receivedAt.toISOString()}] From: ${who}`,
				`Subject: ${message.subject ?? "(no subject)"}`,
				body,
			].join("\n");
		})
		.join("\n\n---\n\n");

	let response: Anthropic.Message;
	try {
		response = await anthropic.messages.create({
			model: "claude-sonnet-5",
			max_tokens: 1024,
			thinking: { type: "disabled" },
			system: [
				"You match a customer support conversation to one order from that customer's Shopify history.",
				"Use order numbers, products, dates, amounts, shipping details, and tracking mentioned in the messages.",
				"Pick an order only when the conversation identifies it. If several orders could fit, or none are mentioned, omit matched_order_id.",
				"Never invent an order id that was not in the provided list.",
			].join(" "),
			tools: [MATCH_TOOL],
			tool_choice: { type: "tool", name: "submit_order_match" },
			messages: [
				{
					role: "user",
					content: [
						`Customer: ${input.customerName ? `${input.customerName} <${input.customerEmail}>` : input.customerEmail}`,
						"",
						"--- Conversation (oldest first) ---",
						threadText || "(no messages)",
						"",
						"--- Customer order history (pick one by id, or omit if none fit) ---",
						JSON.stringify(input.orders.map(serializeHistoryOrder), null, 2),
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
		console.error("[match-ticket-order]", detail);
		return { orderId: null, confidence: null, reasoning: null };
	}

	const toolUse = response.content.find(
		(block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
	);
	if (!toolUse) {
		return { orderId: null, confidence: null, reasoning: null };
	}

	const payload = toolUse.input as Record<string, unknown>;
	const orderId = pickMatchedOrderId(candidateIds, payload.matched_order_id);
	return {
		orderId,
		confidence: orderId ? clampMatchConfidence(payload.order_match_confidence) : null,
		reasoning: typeof payload.reasoning === "string" ? payload.reasoning : null,
	};
}

function serializeHistoryOrder(order: ShopifyOrder) {
	return {
		id: order.shopifyOrderId,
		orderName: order.orderName,
		total: order.total,
		financialStatus: order.financialStatus,
		fulfillmentStatus: order.fulfillmentStatus,
		createdAt: order.shopifyCreatedAt,
		cancelledAt: order.cancelledAt,
		refundedAmount: order.refundedAmount,
		tags: order.tags,
		lineItems: order.lineItems.map((item) => ({
			name: item.name,
			quantity: item.quantity,
			sku: item.sku,
		})),
		shipping: order.shippingAddress
			? {
					city: order.shippingAddress.city,
					provinceCode: order.shippingAddress.provinceCode,
					zip: order.shippingAddress.zip,
				}
			: null,
	};
}
