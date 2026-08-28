"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { actions, emails, replies, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getOrderById } from "@/lib/shopify/orders";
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

function roundToCents(value: number): number {
	return Math.round(value * 100) / 100;
}

function clampRefundAmount(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.max(0, roundToCents(value));
}

async function getTicketOrderTotal(ticketId: string): Promise<number | null> {
	const [ticket] = await db
		.select({ orderId: tickets.orderId })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	if (!ticket?.orderId) return null;

	const order = await getOrderById(ticket.orderId).catch((err) => {
		console.error("[getTicketOrderTotal] Shopify order lookup failed:", err);
		return null;
	});
	if (order?.total == null) return null;
	const total = Number(order.total);
	return Number.isFinite(total) ? roundToCents(total) : null;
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
	const orderTotal =
		actionType === "issue_refund" ? await getTicketOrderTotal(ticketId) : null;

	if (pendingAction) {
		const payload = asPayload(pendingAction.payload);
		if (actionType === "issue_refund" && payload.refundAmount == null) {
			if (typeof payload.refundPercent === "number" && orderTotal != null) {
				const percent = Math.min(100, Math.max(0, payload.refundPercent));
				payload.refundAmount = roundToCents((orderTotal * percent) / 100);
			} else if (orderTotal != null) {
				payload.refundAmount = orderTotal;
			}
			delete payload.refundPercent;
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
			payload:
				actionType === "issue_refund" && orderTotal != null
					? { refundAmount: orderTotal }
					: {},
		});
	}

	revalidatePath("/main");
}

/** Persist the dollar refund amount on an `issue_refund` action. */
export async function updateRefundAmount(
	ticketId: string,
	actionId: string,
	amount: number,
) {
	await requireSession();
	await requireMutableTicket(ticketId);

	const [action] = await db
		.select({ id: actions.id, type: actions.type, payload: actions.payload })
		.from(actions)
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)))
		.limit(1);

	if (!action || action.type !== "issue_refund") {
		throw new Error("Refund amount can only be set on an issue refund action");
	}

	const payload = asPayload(action.payload);
	payload.refundAmount = clampRefundAmount(amount);
	delete payload.refundPercent;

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
			.select({ customerEmail: tickets.customerEmail })
			.from(tickets)
			.where(eq(tickets.id, ticketId))
			.limit(1);
		if (ticket) {
			const [originatingEmail] = await db
				.select({ subject: emails.subject })
				.from(emails)
				.where(eq(emails.ticketId, ticketId))
				.limit(1);
			await db.insert(replies).values({
				ticketId,
				actionId,
				status: "draft",
				fromEmail: "hello@drinknooly.com",
				toEmail: ticket.customerEmail,
				subject: originatingEmail?.subject ?? null,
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
