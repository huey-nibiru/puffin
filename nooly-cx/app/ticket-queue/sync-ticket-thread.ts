"use server";

import { eq } from "drizzle-orm";
import { revalidateTicketView } from "./ticket-read-cache";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { syncGmailThread } from "@/lib/gmail/sync-thread";

export type SyncTicketThreadResult =
	| { ok: true; ingested: number }
	| { ok: false; error: string };

export async function syncTicketThread(
	ticketId: string,
): Promise<SyncTicketThreadResult> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	if (!ticketId) {
		return { ok: false, error: "Ticket not found." };
	}

	const [ticket] = await db
		.select({
			id: tickets.id,
			gmailThreadId: tickets.gmailThreadId,
			status: tickets.status,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}
	if (ticket.status === "spam" || ticket.status === "trash") {
		return { ok: true, ingested: 0 };
	}

	const result = await syncGmailThread(ticket.gmailThreadId);
	if (result.ingested > 0) {
		revalidateTicketView(ticketId);
	}
	if (result.errors.length > 0 && result.ingested === 0) {
		return { ok: false, error: result.errors[0] ?? "Failed to sync thread." };
	}
	return { ok: true, ingested: result.ingested };
}
