"use server";

import { auth } from "@/lib/auth";
import { getTicketDetail } from "./queries";

/**
 * Starts the same ticket read the click will render, so a hover and the
 * following navigation share one Gmail sync, one Shopify order fetch, and
 * one customer profile load.
 */
export async function warmTicketRead(ticketId: string) {
	const session = await auth();
	if (!session?.hasAccess || !ticketId) return;
	await getTicketDetail(ticketId);
}
