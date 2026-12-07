/**
 * Auto-labeling system for tickets.
 * Generates contextual labels based on ticket content, category, and order status.
 */

import type { Ticket } from "@/db/schema";
import { generateCompletion } from "./provider";

/**
 * Default label configuration.
 * Can be customized per workspace via environment variables.
 */
export const DEFAULT_LABELS = [
	// Order status
	"where-is-my-order",
	"late-delivery",
	"already-shipped",
	"not-yet-shipped",

	// Product issues
	"damaged-item",
	"wrong-item",
	"missing-item",
	"defective-product",

	// Financial
	"refund-request",
	"charge-dispute",
	"discount-code",

	// Returns & Exchanges
	"return-request",
	"exchange-request",

	// Subscription
	"subscription-cancel",
	"subscription-pause",
	"subscription-change",

	// Customer type
	"first-order",
	"vip-customer",
	"repeat-customer",

	// Priority
	"urgent",
	"escalated",

	// Communication
	"follow-up",
	"complaint",
	"praise",
];

/**
 * Get available labels from configuration or use defaults.
 */
export function getAvailableLabels(): string[] {
	const configured = process.env.TICKET_LABELS;
	if (configured) {
		return configured
			.split(",")
			.map((label) => label.trim())
			.filter(Boolean);
	}
	return DEFAULT_LABELS;
}

/**
 * Generate contextual labels for a ticket.
 */
export async function generateTicketLabels(input: {
	category: string | null;
	message: string | null;
	customerEmail: string;
	orderId: string | null;
	priority: string;
}): Promise<string[]> {
	const availableLabels = getAvailableLabels();

	const response = await generateCompletion(
		[
			{
				role: "user",
				content: `Analyze this support ticket and select 2-5 applicable labels from the list below. Return ONLY the label names separated by commas, no explanations.

Available labels: ${availableLabels.join(", ")}

Ticket details:
- Category: ${input.category || "unknown"}
- Priority: ${input.priority}
- Has Order: ${input.orderId ? "yes" : "no"}
- Message: ${input.message?.slice(0, 500) || "(no message)"}`,
			},
		],
		{
			maxTokens: 100,
			temperature: 0.2,
			system:
				"You are a ticket classification assistant. Select the most relevant labels.",
		},
	);

	// Parse labels from response
	const labels = response.content
		.split(",")
		.map((label) => label.trim().toLowerCase())
		.filter((label) => availableLabels.includes(label))
		.slice(0, 5); // Max 5 labels

	// Add category-based labels if not already included
	if (input.category === "wismo" && !labels.includes("where-is-my-order")) {
		labels.unshift("where-is-my-order");
	} else if (
		input.category === "damaged_item" &&
		!labels.includes("damaged-item")
	) {
		labels.unshift("damaged-item");
	} else if (
		input.category === "refund_request" &&
		!labels.includes("refund-request")
	) {
		labels.unshift("refund-request");
	}

	// Add priority label
	if (input.priority === "urgent" && !labels.includes("urgent")) {
		labels.push("urgent");
	}

	return labels.slice(0, 5);
}

/**
 * Update ticket with generated labels.
 */
export async function updateTicketLabels(
	ticket: Ticket,
	labels: string[],
): Promise<void> {
	const { db } = await import("@/db");
	const { tickets } = await import("@/db/schema");
	const { eq } = await import("drizzle-orm");

	await db
		.update(tickets)
		.set({
			labels,
			updatedAt: new Date(),
		})
		.where(eq(tickets.id, ticket.id));
}
