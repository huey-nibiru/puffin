"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { actions, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { isActionType, type ActionType } from "./action-types";

async function requireSession() {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	return session;
}

async function getPendingAction(ticketId: string) {
	const [pendingAction] = await db
		.select({ id: actions.id })
		.from(actions)
		.where(and(eq(actions.ticketId, ticketId), eq(actions.status, "pending_approval")))
		.limit(1);
	return pendingAction ?? null;
}

/** Existing behavior: swap the proposed action type via the dropdown ("Do something else"). */
export async function selectTicketAction(ticketId: string, actionType: ActionType) {
	await requireSession();

	if (!isActionType(actionType)) {
		throw new Error("Invalid action type");
	}

	const [ticket] = await db
		.select({ id: tickets.id, status: tickets.status })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		throw new Error("Ticket not found");
	}

	const pendingAction = await getPendingAction(ticketId);
	const now = new Date();

	if (pendingAction) {
		await db
			.update(actions)
			.set({ type: actionType, updatedAt: now })
			.where(eq(actions.id, pendingAction.id));
	} else {
		await db.insert(actions).values({
			ticketId,
			type: actionType,
			status: "pending_approval",
		});
	}

	if (ticket.status === "new" || ticket.status === "analyzing") {
		await db
			.update(tickets)
			.set({ status: "awaiting_approval", updatedAt: now })
			.where(eq(tickets.id, ticketId));
	}

	revalidatePath("/main");
}

/** "Confirm" in the detected-reason card, and "Handle this yourself" in the bottom bar. */
export async function confirmTicketAction(ticketId: string, actionId: string) {
	await requireSession();
	const now = new Date();

	await db
		.update(actions)
		.set({ status: "approved", updatedAt: now })
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)));

	await db
		.update(tickets)
		.set({ status: "approved", updatedAt: now })
		.where(eq(tickets.id, ticketId));

	revalidatePath("/main");
}

/** "Edit the reply" — overwrite the drafted reply before it goes out. */
export async function updateReplyDraft(ticketId: string, actionId: string, body: string) {
	await requireSession();

	// TODO: this assumes `actions.replyDraft` (or a `replies` table row) is
	// where the draft lives. Point this at your real column/table.
	await db
		.update(actions)
		.set({ replyDraft: body, updatedAt: new Date() } as never)
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)));

	revalidatePath("/main");
}

/** "Come back to this" — no status change, just bumps it for a later pass. */
export async function deferTicket(ticketId: string) {
	await requireSession();
	// TODO: if you want deferred tickets to resurface differently in the
	// queue (e.g. sorted last, or with a "snoozed" badge), track that here
	// — for now this is a no-op placeholder so the button has somewhere to go.
	revalidatePath("/main");
}
