"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { actions, emails, replies, tickets, users } from "@/db/schema";
import { recordActionReviewed } from "@/lib/agent-kpis";
import { getOrderById } from "@/lib/shopify/orders";
import { isActionType, issueSummaryLabel, type ActionType } from "./action-types";
import { assignTicket } from "./assign-ticket";
import { formatAssigneeName } from "./format";
import { requireTicketEditor } from "./require-ticket-editor";
import { writeTicketRemark } from "./write-ticket-remark";

async function getPendingAction(ticketId: string) {
	const [pendingAction] = await db
		.select({
			id: actions.id,
			type: actions.type,
			payload: actions.payload,
		})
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

/** Existing behavior: swap the proposed action type via the dropdown ("Do something else"). */
export async function selectTicketAction(ticketId: string, actionType: ActionType) {
	if (!isActionType(actionType)) {
		throw new Error("Invalid action type");
	}

	const { session } = await requireTicketEditor(ticketId);

	const pendingAction = await getPendingAction(ticketId);
	const now = new Date();
	const orderTotal =
		actionType === "issue_refund" ? await getTicketOrderTotal(ticketId) : null;

	const previousType =
		pendingAction && isActionType(pendingAction.type) ? pendingAction.type : null;
	const summaryChanged = previousType !== actionType;

	if (pendingAction) {
		const payload = asPayload(pendingAction.payload);
		if (summaryChanged) {
			payload.agentOverrode = true;
		}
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

	if (summaryChanged) {
		await writeIssueSummaryRemark(ticketId, session.user.id, now, {
			kind: previousType ? "changed" : "set",
			previousType,
			nextType: actionType,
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
	await requireTicketEditor(ticketId);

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

function lineItemTotal(item: { quantity: number; price: string | null }): number {
	const price = Number(item.price);
	if (!Number.isFinite(price)) return 0;
	return roundToCents(price * (item.quantity ?? 1));
}

async function getTicketOrderLineItems(ticketId: string) {
	const [ticket] = await db
		.select({ orderId: tickets.orderId })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	if (!ticket?.orderId) return [];

	const order = await getOrderById(ticket.orderId).catch((err) => {
		console.error("[getTicketOrderLineItems] Shopify order lookup failed:", err);
		return null;
	});
	return (order?.lineItems ?? []).filter((item) => Boolean(item.name?.trim()));
}

/** Persist which order line items are included in an `issue_refund` action. */
export async function updateRefundItems(
	ticketId: string,
	actionId: string,
	itemIndexes: number[],
) {
	await requireTicketEditor(ticketId);

	const [action] = await db
		.select({ id: actions.id, type: actions.type, payload: actions.payload })
		.from(actions)
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)))
		.limit(1);

	if (!action || action.type !== "issue_refund") {
		throw new Error("Refund items can only be set on an issue refund action");
	}

	const lineItems = await getTicketOrderLineItems(ticketId);
	const indexes = [
		...new Set(
			itemIndexes.filter(
				(value) =>
					Number.isInteger(value) && value >= 0 && value < lineItems.length,
			),
		),
	].sort((a, b) => a - b);

	const amount = indexes.reduce(
		(sum, index) => sum + lineItemTotal(lineItems[index]!),
		0,
	);

	const payload = asPayload(action.payload);
	payload.refundItemIndexes = indexes;
	payload.refundAmount = clampRefundAmount(amount);
	delete payload.refundPercent;

	await db
		.update(actions)
		.set({ payload, updatedAt: new Date() })
		.where(eq(actions.id, action.id));

	revalidatePath("/main");
}

/** Persist which order line items are included in an `issue_replacement` action. */
export async function updateReplacementItems(
	ticketId: string,
	actionId: string,
	itemIndexes: number[],
) {
	await requireTicketEditor(ticketId);

	const [action] = await db
		.select({ id: actions.id, type: actions.type, payload: actions.payload })
		.from(actions)
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)))
		.limit(1);

	if (!action || action.type !== "issue_replacement") {
		throw new Error(
			"Replacement items can only be set on an issue replacement action",
		);
	}

	const lineItems = await getTicketOrderLineItems(ticketId);
	const indexes = [
		...new Set(
			itemIndexes.filter(
				(value) =>
					Number.isInteger(value) && value >= 0 && value < lineItems.length,
			),
		),
	].sort((a, b) => a - b);

	const payload = asPayload(action.payload);
	payload.replacementItemIndexes = indexes;

	await db
		.update(actions)
		.set({ payload, updatedAt: new Date() })
		.where(eq(actions.id, action.id));

	revalidatePath("/main");
}

/** Persist which admin should receive an `escalate_to_human` action. */
export async function updateEscalateTarget(
	ticketId: string,
	actionId: string,
	userId: string,
) {
	await requireTicketEditor(ticketId);

	const [action] = await db
		.select({ id: actions.id, type: actions.type, payload: actions.payload })
		.from(actions)
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)))
		.limit(1);

	if (!action || action.type !== "escalate_to_human") {
		throw new Error("Escalate target can only be set on escalate to management");
	}

	const [admin] = await db
		.select({ id: users.id, role: users.role, status: users.status })
		.from(users)
		.where(eq(users.id, userId))
		.limit(1);
	if (!admin || admin.role !== "admin" || admin.status === "revoked") {
		throw new Error("Choose an admin to escalate to.");
	}

	const payload = asPayload(action.payload);
	payload.escalateToUserId = userId;

	await db
		.update(actions)
		.set({ payload, updatedAt: new Date() })
		.where(eq(actions.id, action.id));

	revalidatePath("/main");
}

/** "Confirm" in the detected-reason card, and "Handle this yourself" in the bottom bar. */
export async function confirmTicketAction(ticketId: string, actionId: string) {
	const { session } = await requireTicketEditor(ticketId);
	const now = new Date();

	const [action] = await db
		.select({
			id: actions.id,
			type: actions.type,
			status: actions.status,
			payload: actions.payload,
		})
		.from(actions)
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)))
		.limit(1);

	if (!action) {
		throw new Error("Action not found");
	}

	const payload = asPayload(action.payload);
	if (action.type === "escalate_to_human") {
		const escalateToUserId =
			typeof payload.escalateToUserId === "string"
				? payload.escalateToUserId
				: "";
		if (!escalateToUserId) {
			throw new Error("Choose an admin to escalate to.");
		}
		const assigned = await assignTicket(ticketId, escalateToUserId);
		if (!assigned.ok) {
			throw new Error(assigned.error);
		}
	}

	await db
		.update(actions)
		.set({
			status: "approved",
			reviewedBy: session.user.id,
			reviewedAt: now,
			updatedAt: now,
		})
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)));

	if (action.status === "pending_approval") {
		const refundAmount =
			action.type === "issue_refund" && typeof payload.refundAmount === "number"
				? payload.refundAmount
				: 0;
		await recordActionReviewed(session.user.id, {
			overridden: payload.agentOverrode === true,
			refundCents: Math.round(refundAmount * 100),
		});
		const confirmedType = isActionType(action.type) ? action.type : null;
		await writeIssueSummaryRemark(ticketId, session.user.id, now, {
			kind: "confirmed",
			nextType: confirmedType,
			escalateToUserId:
				action.type === "escalate_to_human" &&
				typeof payload.escalateToUserId === "string"
					? payload.escalateToUserId
					: null,
		});
	}

	revalidatePath("/main");
}

/** "Edit the reply" — overwrite the drafted reply before it goes out. */
export async function updateReplyDraft(ticketId: string, actionId: string, body: string) {
	await requireTicketEditor(ticketId);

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
	await requireTicketEditor(ticketId);
	await db
		.update(tickets)
		.set({ status: "snoozed", updatedAt: new Date() })
		.where(eq(tickets.id, ticketId));
	revalidatePath("/main");
}

async function writeIssueSummaryRemark(
	ticketId: string,
	userId: string,
	at: Date,
	event: {
		kind: "changed" | "set" | "confirmed";
		previousType?: ActionType | null;
		nextType: ActionType | null;
		escalateToUserId?: string | null;
	},
) {
	const [ticket] = await db
		.select({ category: tickets.category })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	const category = ticket?.category ?? null;
	const nextLabel = issueSummaryLabel(event.nextType, category);

	let body: string;
	if (event.kind === "changed") {
		const previousLabel = issueSummaryLabel(event.previousType ?? null, category);
		body = `Changed issue summary from ${previousLabel} to ${nextLabel}.`;
	} else if (event.kind === "set") {
		body = `Set issue summary to ${nextLabel}.`;
	} else {
		body = `Confirmed issue summary: ${nextLabel}.`;
		if (event.escalateToUserId) {
			const [admin] = await db
				.select({ name: users.name, email: users.email })
				.from(users)
				.where(eq(users.id, event.escalateToUserId))
				.limit(1);
			if (admin) {
				body += ` Assigned to ${formatAssigneeName(admin)}.`;
			}
		}
	}

	await writeTicketRemark(ticketId, userId, body, at);
}
