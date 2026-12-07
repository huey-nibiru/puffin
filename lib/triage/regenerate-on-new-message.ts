/**
 * Regenerate ticket summary and update labels when new messages arrive.
 * Called when a new email is attached to an existing ticket.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { regenerateTicketSummary } from "@/lib/ai/ticket-summary";

/**
 * Update ticket metadata when a new message is added to the thread.
 */
export async function regenerateTicketMetadata(
	ticketId: string,
): Promise<void> {
	try {
		// Regenerate summary with the updated thread
		await regenerateTicketSummary(ticketId);

		// Update the ticket's updatedAt timestamp
		await db
			.update(tickets)
			.set({ updatedAt: new Date() })
			.where(eq(tickets.id, ticketId));
	} catch (err) {
		console.error(
			`[ticket-metadata] Failed to regenerate for ticket ${ticketId}:`,
			err,
		);
		throw err;
	}
}
