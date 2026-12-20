"use server";

import { auth } from "@/lib/auth";
import { getTicketDetail } from "./queries";

/**
 * Starts the same ticket read the click will render, so a hover and the
 * following navigation share one Gmail thread sync and one warm DB read.
 */
export async function warmTicketRead(ticketId: string) {
	const session = await auth();
	if (!session?.shopConnected || !ticketId) return;
	await getTicketDetail(ticketId);
}
