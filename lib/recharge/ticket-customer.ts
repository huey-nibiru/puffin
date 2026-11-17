import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { getOrderById } from "@/lib/shopify/orders";

/** Email Recharge should search: the Shopify order email, then the ticket customer. */
export async function resolveTicketCustomerEmail(
	ticketId: string,
): Promise<string | null> {
	const [ticket] = await db
		.select({
			customerEmail: tickets.customerEmail,
			shopifyCustomerEmail: tickets.shopifyCustomerEmail,
			orderId: tickets.orderId,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	if (!ticket) return null;

	if (ticket.orderId) {
		const order = await getOrderById(ticket.orderId).catch((error) => {
			console.error("[recharge] Shopify order lookup failed:", error);
			return null;
		});
		const orderEmail = order?.email?.trim().toLowerCase();
		if (orderEmail) return orderEmail;
	}

	return (
		ticket.shopifyCustomerEmail?.trim().toLowerCase() ||
		ticket.customerEmail.trim().toLowerCase() ||
		null
	);
}
