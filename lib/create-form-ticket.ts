import { db } from "@/db";
import { tickets, type Ticket } from "@/db/schema";
import { findOrdersByEmail } from "@/lib/shopify/orders";
import { formatTicketNumber } from "@/lib/workspace";

const CATEGORIES = [
	"damaged_item",
	"refund_request",
	"wismo",
	"missing_item",
	"general_inquiry",
	"other",
] as const;

export type FormTicketCategory = (typeof CATEGORIES)[number];

export type CreateFormTicketInput = {
	customerName: string;
	customerEmail: string;
	orderNumber?: string | null;
	category: string;
	message: string;
};

export type CreateFormTicketResult =
	| { ok: true; ticket: Ticket; ticketNumber: string }
	| { ok: false; status: 400; error: string; fields: Record<string, string> }
	| { ok: false; status: 500; error: string };

function isCategory(value: string): value is FormTicketCategory {
	return (CATEGORIES as readonly string[]).includes(value);
}

function normalizeOrderNumber(raw: string): string {
	return raw.trim().replace(/^#/, "").replace(/\s+/g, "");
}

async function resolveOrderId(
	orderNumber: string | null,
	customerEmail: string,
): Promise<string | null> {
	if (!orderNumber) return null;
	const normalized = normalizeOrderNumber(orderNumber);
	if (!normalized) return null;

	const orders = await findOrdersByEmail(customerEmail, { first: 25 });
	const match = orders.find((order) => {
		const name = order.orderName.replace(/^#/, "");
		return (
			name === normalized ||
			order.orderName === orderNumber.trim() ||
			order.orderName === `#${normalized}`
		);
	});
	return match?.shopifyOrderId ?? null;
}

/**
 * Creates a ticket from the public customer form. Resolves an optional
 * order number against live Shopify orders for the submitted email.
 */
export async function createFormTicket(
	input: CreateFormTicketInput,
): Promise<CreateFormTicketResult> {
	const customerName = input.customerName.trim();
	const customerEmail = input.customerEmail.trim().toLowerCase();
	const message = input.message.trim();
	const orderNumber = input.orderNumber?.trim() || null;
	const fields: Record<string, string> = {};

	if (!customerName) fields.customerName = "Enter your name.";
	if (!customerEmail) fields.customerEmail = "Enter your email.";
	else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
		fields.customerEmail = "That email doesn't look right.";
	}
	const category = isCategory(input.category) ? input.category : null;
	if (!category) fields.category = "Pick a category.";
	if (!message) fields.message = "Tell us what happened.";

	if (!category || Object.keys(fields).length > 0) {
		return {
			ok: false,
			status: 400,
			error: "Check the highlighted fields.",
			fields,
		};
	}

	try {
		const orderId = await resolveOrderId(orderNumber, customerEmail);
		const storedMessage =
			orderNumber && !orderId
				? `${message}\n\nOrder number: ${orderNumber}`
				: message;

		const [ticket] = await db
			.insert(tickets)
			.values({
				gmailThreadId: `web-form-${crypto.randomUUID()}`,
				customerEmail,
				customerName,
				message: storedMessage,
				category,
				orderId,
				openedAt: new Date(),
			})
			.returning();

		return {
			ok: true,
			ticket,
			ticketNumber: formatTicketNumber(ticket.id),
		};
	} catch (error) {
		console.error("[create-form-ticket]", error);
		return {
			ok: false,
			status: 500,
			error: "Could not send ticket. Try again.",
		};
	}
}
