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
		.select({ id: actions.id, payload: actions.payload })
		.from(actions)
		.where(and(eq(actions.ticketId, ticketId), eq(actions.status, "pending_approval")))
		.limit(1);
	return pendingAction ?? null;
}

function asPayload(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {};
	return value as Record<string, unknown>;
}

function clampRefundPercent(value: number): number {
	if (!Number.isFinite(value)) return 100;
	return Math.min(100, Math.max(0, Math.round(value)));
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
		const payload = asPayload(pendingAction.payload);
		if (actionType === "issue_refund" && payload.refundPercent == null) {
			payload.refundPercent = 100;
		}
		await db
			.update(actions)
			.set({ type: actionType, payload, updatedAt: now })
			.where(eq(actions.id, pendingAction.id));
	} else {
		await db.insert(actions).values({
			ticketId,
			type: actionType,
			status: "pending_approval",
			payload: actionType === "issue_refund" ? { refundPercent: 100 } : {},
		});
	}

	revalidatePath("/main");
}

/** Persist the 0–100 refund percentage on an `issue_refund` action. */
export async function updateRefundPercent(
	ticketId: string,
	actionId: string,
	percent: number,
) {
	await requireSession();
	await requireMutableTicket(ticketId);

	const [action] = await db
		.select({ id: actions.id, type: actions.type, payload: actions.payload })
		.from(actions)
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)))
		.limit(1);

	if (!action || action.type !== "issue_refund") {
		throw new Error("Refund percent can only be set on an issue refund action");
	}

	const payload = asPayload(action.payload);
	payload.refundPercent = clampRefundPercent(percent);

	await db
		.update(actions)
		.set({ payload, updatedAt: new Date() })
		.where(eq(actions.id, action.id));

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
