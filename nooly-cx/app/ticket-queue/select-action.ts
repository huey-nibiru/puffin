"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { actions, replies, tickets } from "@/db/schema";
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

async function requireMutableTicket(ticketId: string) {
	const [ticket] = await db
		.select({ id: tickets.id, status: tickets.status })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		throw new Error("Ticket not found");
	}
	if (ticket.status === "spam" || ticket.status === "trash") {
		throw new Error("This ticket cannot be updated");
	}
	return ticket;
}

/** Existing behavior: swap the proposed action type via the dropdown ("Do something else"). */
export async function selectTicketAction(ticketId: string, actionType: ActionType) {
	await requireSession();

	if (!isActionType(actionType)) {
		throw new Error("Invalid action type");
	}

	await requireMutableTicket(ticketId);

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

	revalidatePath("/main");
}

/** "Confirm" in the detected-reason card, and "Handle this yourself" in the bottom bar. */
export async function confirmTicketAction(ticketId: string, actionId: string) {
	await requireSession();
	await requireMutableTicket(ticketId);
	const now = new Date();

	await db
		.update(actions)
		.set({ status: "approved", updatedAt: now })
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)));

	revalidatePath("/main");
}

/** "Edit the reply" — overwrite the drafted reply before it goes out. */
export async function updateReplyDraft(ticketId: string, actionId: string, body: string) {
	await requireSession();
	await requireMutableTicket(ticketId);

	const now = new Date();
	const [existingReply] = await db
		.select({ id: replies.id })
		.from(replies)
		.where(
			and(
				eq(replies.ticketId, ticketId),
				eq(replies.actionId, actionId),
				eq(replies.status, "draft"),
			),
		)
		.limit(1);

	if (existingReply) {
		await db
			.update(replies)
			.set({ bodyText: body, updatedAt: now })
			.where(eq(replies.id, existingReply.id));
	} else {
		const [ticket] = await db
			.select({ customerEmail: tickets.customerEmail, subject: tickets.subject })
			.from(tickets)
			.where(eq(tickets.id, ticketId))
			.limit(1);
		if (ticket) {
			await db.insert(replies).values({
				ticketId,
				actionId,
				status: "draft",
				fromEmail: "hello@drinknooly.com",
				toEmail: ticket.customerEmail,
				subject: ticket.subject,
				bodyText: body,
				draftedBy: "user",
			});
		}
	}

	revalidatePath("/main");
}

/** "Come back to this" — park the ticket until it should resurface. */
export async function deferTicket(ticketId: string) {
	await requireSession();
	await requireMutableTicket(ticketId);
	await db
		.update(tickets)
		.set({ status: "snoozed", updatedAt: new Date() })
		.where(eq(tickets.id, ticketId));
	revalidatePath("/main");
}
