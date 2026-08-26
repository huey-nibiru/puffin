import { eq, or } from "drizzle-orm";
import { db } from "@/db";
import { ordersCache, tickets, type Ticket } from "@/db/schema";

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
	subject: string;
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

	const rows = await db
		.select({
			id: ordersCache.id,
			email: ordersCache.email,
		})
		.from(ordersCache)
		.where(
			or(
				eq(ordersCache.orderName, `#${normalized}`),
				eq(ordersCache.orderName, normalized),
				eq(ordersCache.orderName, orderNumber.trim()),
			),
		)
		.limit(10);

	if (rows.length === 0) return null;

	const email = customerEmail.toLowerCase();
	const emailMatch = rows.find((row) => row.email.toLowerCase() === email);
	return (emailMatch ?? rows[0]).id;
}

/**
 * Creates a ticket from the public customer form. Reads orders_cache to
 * resolve an optional order number into tickets.order_id; writes only to
 * the tickets table.
 */
export async function createFormTicket(
	input: CreateFormTicketInput,
): Promise<CreateFormTicketResult> {
	const customerName = input.customerName.trim();
	const customerEmail = input.customerEmail.trim().toLowerCase();
	const subject = input.subject.trim();
	const orderNumber = input.orderNumber?.trim() || null;
	const fields: Record<string, string> = {};

	if (!customerName) fields.customerName = "Enter your name.";
	if (!customerEmail) fields.customerEmail = "Enter your email.";
	else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
		fields.customerEmail = "That email doesn't look right.";
	}
	if (!isCategory(input.category)) fields.category = "Pick a category.";
	if (!subject) fields.subject = "Tell us what happened.";

	if (Object.keys(fields).length > 0) {
		return {
			ok: false,
			status: 400,
			error: "Check the highlighted fields.",
			fields,
		};
	}

	try {
		const orderId = await resolveOrderId(orderNumber, customerEmail);
		const storedSubject =
			orderNumber && !orderId
				? `${subject}\n\nOrder number: ${orderNumber}`
				: subject;

		const [ticket] = await db
			.insert(tickets)
			.values({
				gmailThreadId: `web-form-${crypto.randomUUID()}`,
				customerEmail,
				customerName,
				subject: storedSubject,
				category: input.category,
				orderId,
				openedAt: new Date(),
			})
			.returning();

		return {
			ok: true,
			ticket,
			ticketNumber: `NOOLY-CX-${ticket.id.slice(0, 5)}`,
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
