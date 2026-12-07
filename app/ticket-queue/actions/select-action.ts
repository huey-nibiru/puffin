"use server";

import { and, desc, eq, isNull } from "drizzle-orm";
import { revalidateTicketView } from "../_shared/ticket-read-cache";
import { db } from "@/db";
import { actions, emails, memberships, replies, tickets, users } from "@/db/schema";
import { recordActionReviewed } from "@/lib/agent-kpis";
import { supportFromAddress } from "@/lib/gmail/send-reply";
import { type SubscriptionOperation } from "@/lib/recharge/subscriptions";
import {
	clampUnitQuantity,
	parseItemQuantitySelections,
	refundableUnitCount,
	type ItemQuantitySelection,
} from "@/lib/shopify/line-quantity";
import {
	getOrderById,
	invalidateCachedOrder,
	type ShopifyLineItem,
	type ShopifyOrder,
} from "@/lib/shopify/orders";
import {
	cancelShopifyOrder,
	createReplacementOrder,
	getOrderForResolution,
	refundSelectedItems,
	visibleResolutionItems,
} from "@/lib/shopify/resolutions";
import {
	isActionType,
	isShopifyResolutionAction,
	issueSummaryLabel,
	type ActionType,
} from "../_shared/action-types";
import { assignTicket } from "./assign-ticket";
import {
	formatAssigneeName,
	formatAssigneeWithEmail,
	formatCurrency,
	formatLongDate,
} from "../_shared/format";
import { requireTicketEditor } from "../_shared/require-ticket-editor";
import { setTicketStatus } from "./update-ticket-status";
import { sendEscalationEmail } from "./send-escalation-email";
import { writeTicketRemark } from "./write-ticket-remark";

async function getPendingAction(ticketId: string) {
	const [pendingAction] = await db
		.select({
			id: actions.id,
			type: actions.type,
			payload: actions.payload,
		})
		.from(actions)
		.where(
			and(
				eq(actions.ticketId, ticketId),
				eq(actions.status, "pending_approval"),
			),
		)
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
export async function selectTicketAction(
	ticketId: string,
	actionType: ActionType,
) {
	if (!isActionType(actionType)) {
		throw new Error("Invalid action type");
	}

	const { session } = await requireTicketEditor(ticketId);

	const pendingAction = await getPendingAction(ticketId);
	const now = new Date();
	const orderTotal =
		actionType === "issue_refund" ? await getTicketOrderTotal(ticketId) : null;

	const previousType =
		pendingAction && isActionType(pendingAction.type)
			? pendingAction.type
			: null;
	const summaryChanged = previousType !== actionType;

	if (pendingAction) {
		const payload = asPayload(pendingAction.payload);
		if (summaryChanged) {
			payload.agentOverrode = true;
		}
		if (actionType === "issue_refund") {
			if (payload.refundAmount == null) {
				if (typeof payload.refundPercent === "number" && orderTotal != null) {
					const percent = Math.min(100, Math.max(0, payload.refundPercent));
					payload.refundAmount = roundToCents((orderTotal * percent) / 100);
				} else if (orderTotal != null) {
					payload.refundAmount = orderTotal;
				}
				delete payload.refundPercent;
			}
			if (typeof payload.includeShipping !== "boolean") {
				payload.includeShipping = true;
			}
			if (typeof payload.includeDiscount !== "boolean") {
				payload.includeDiscount = true;
			}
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
					? {
							refundAmount: orderTotal,
							includeShipping: true,
							includeDiscount: true,
						}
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

	revalidateTicketView(ticketId);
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

	revalidateTicketView(ticketId);
}

function lineItemTotal(item: {
	quantity: number;
	refundableQuantity?: number;
	price: string | null;
	discountedTotal: string | null;
	amountAfterDiscounts?: string | null;
	taxAmount?: string | null;
}): number {
	const after = Number(item.amountAfterDiscounts);
	if (
		item.amountAfterDiscounts != null &&
		item.amountAfterDiscounts !== "" &&
		Number.isFinite(after)
	) {
		const qty = item.quantity > 0 ? item.quantity : 1;
		const refundable =
			typeof item.refundableQuantity === "number" &&
			item.refundableQuantity >= 0
				? item.refundableQuantity
				: qty;
		const tax = Number(item.taxAmount);
		const taxAmount = Number.isFinite(tax)
			? tax * Math.min(1, refundable / qty)
			: 0;
		return roundToCents(after + taxAmount);
	}
	if (item.discountedTotal != null && item.discountedTotal !== "") {
		const discounted = Number(item.discountedTotal);
		if (Number.isFinite(discounted)) return roundToCents(discounted);
	}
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
		console.error(
			"[getTicketOrderLineItems] Shopify order lookup failed:",
			err,
		);
		return null;
	});
	return (order?.lineItems ?? []).filter((item) =>
		Boolean(item.name?.trim() || item.title?.trim()),
	);
}

/** Persist which order line items, and how many units, are included in an `issue_refund` action. */
export async function updateRefundItems(
	ticketId: string,
	actionId: string,
	itemIndexes: number[],
	options?: {
		includeShipping?: boolean;
		includeDiscount?: boolean;
		amount?: number;
		quantities?: ItemQuantitySelection[];
	},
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
	const selections = normalizeQuantitySelections(
		lineItems,
		options?.quantities ?? fullLineSelections(itemIndexes),
		"refund",
	);
	const indexes = selections.map((entry) => entry.index);

	const amount = selections.reduce((sum, entry) => {
		const item = lineItems[entry.index];
		if (!item) return sum;
		return sum + scaledLineTotal(item, entry.quantity, "refund");
	}, 0);

	const payload = asPayload(action.payload);
	payload.refundItemIndexes = indexes;
	payload.refundItemQuantities = selections;
	payload.refundAmount = clampRefundAmount(
		options?.amount != null ? options.amount : amount,
	);
	if (typeof options?.includeShipping === "boolean") {
		payload.includeShipping = options.includeShipping;
	}
	if (typeof options?.includeDiscount === "boolean") {
		payload.includeDiscount = options.includeDiscount;
	}
	delete payload.refundPercent;

	await db
		.update(actions)
		.set({ payload, updatedAt: new Date() })
		.where(eq(actions.id, action.id));

	revalidateTicketView(ticketId);
}

/** Persist which order line items, and how many units, are included in an `issue_replacement` action. */
export async function updateReplacementItems(
	ticketId: string,
	actionId: string,
	itemIndexes: number[],
	quantities?: ItemQuantitySelection[],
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
	const selections = normalizeQuantitySelections(
		lineItems,
		quantities ?? fullLineSelections(itemIndexes),
		"replace",
	);

	const payload = asPayload(action.payload);
	payload.replacementItemIndexes = selections.map((entry) => entry.index);
	payload.replacementItemQuantities = selections;

	await db
		.update(actions)
		.set({ payload, updatedAt: new Date() })
		.where(eq(actions.id, action.id));

	revalidateTicketView(ticketId);
}

/** Persist which admin should receive an `escalate_to_human` action. */
export async function updateEscalateTarget(
	ticketId: string,
	actionId: string,
	userId: string,
) {
	const { session } = await requireTicketEditor(ticketId);

	const [action] = await db
		.select({ id: actions.id, type: actions.type, payload: actions.payload })
		.from(actions)
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)))
		.limit(1);

	if (!action || action.type !== "escalate_to_human") {
		throw new Error(
			"Escalate target can only be set on escalate to management",
		);
	}

	const [admin] = await db
		.select({ role: memberships.role, status: memberships.status })
		.from(memberships)
		.where(
			and(
				eq(memberships.userId, userId),
				eq(memberships.workspaceId, session.activeWorkspaceId),
			),
		)
		.limit(1);
	if (!admin || admin.role !== "admin" || admin.status !== "active") {
		throw new Error("Choose an admin to escalate to.");
	}

	const payload = asPayload(action.payload);
	payload.escalateToUserId = userId;

	await db
		.update(actions)
		.set({ payload, updatedAt: new Date() })
		.where(eq(actions.id, action.id));

	revalidateTicketView(ticketId);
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
			executedAt: actions.executedAt,
			executionResult: actions.executionResult,
		})
		.from(actions)
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)))
		.limit(1);

	if (!action) {
		throw new Error("Action not found");
	}

	// Phase 2: Check action permissions
	if (isActionType(action.type)) {
		const { getActionPermissions } = await import("@/lib/action-permissions");
		const permissions = await getActionPermissions(action.type);
		if (!permissions.enabled) {
			throw new Error(`Action type "${action.type}" is currently disabled.`);
		}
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

	let executionResult = asPayload(action.executionResult);
	let executedAt = action.executedAt instanceof Date ? action.executedAt : now;
	const shouldExecuteShopify =
		isShopifyResolutionAction(action.type) && !action.executedAt;
	const shouldSendEscalation =
		action.type === "escalate_to_human" && action.status === "pending_approval";
	const shouldExecute = shouldExecuteShopify || shouldSendEscalation;
	if (shouldExecute) {
		try {
			if (shouldExecuteShopify) {
				executionResult = await executeShopifyResolution(
					ticketId,
					action.id,
					action.type,
					payload,
				);
			} else {
				const escalateToUserId =
					typeof payload.escalateToUserId === "string"
						? payload.escalateToUserId
						: "";
				executionResult = await sendEscalationEmail({
					ticketId,
					escalateToUserId,
					escalatedByUserId: session.user.id,
				});
			}
			executedAt = now;
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: shouldSendEscalation
						? "Failed to send escalation email"
						: "Shopify request failed";
			await db
				.update(actions)
				.set({
					failureReason: message,
					updatedAt: now,
				})
				.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)));
			return { error: message };
		}
	}

	await db
		.update(actions)
		.set({
			status: "approved",
			reviewedBy: session.user.id,
			reviewedAt: now,
			updatedAt: now,
			...(shouldExecute
				? {
						executedAt,
						executionResult,
						failureReason: null,
					}
				: {}),
		})
		.where(and(eq(actions.id, actionId), eq(actions.ticketId, ticketId)));

	if (action.status === "pending_approval") {
		const refundAmount = firstPositiveAmount(
			executionResult.refundAmount,
			payload.refundAmount,
		);
		await recordActionReviewed(session.user.id, {
			overridden: payload.agentOverrode === true,
			refundCents: Math.round((refundAmount ?? 0) * 100),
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
		if (action.type === "issue_refund") {
			const amountLabel = refundAmountLabel(
				refundAmount,
				executionResult.currencyCode,
			);
			await writeTicketRemark(
				ticketId,
				session.user.id,
				amountLabel
					? `Issued a Shopify refund of ${amountLabel} on the matched order.`
					: "Issued a Shopify refund on the matched order.",
				now,
			);
		}
		if (action.type === "issue_replacement") {
			const orderName =
				typeof executionResult.replacementOrderName === "string"
					? executionResult.replacementOrderName
					: "a new Shopify order";
			await writeTicketRemark(
				ticketId,
				session.user.id,
				`Created complimentary replacement ${orderName}.`,
				now,
			);
		}
		if (action.type === "cancel_order") {
			const orderName =
				typeof executionResult.cancelledOrderName === "string"
					? executionResult.cancelledOrderName
					: "the matched Shopify order";
			const alreadyCancelled = executionResult.alreadyCancelled === true;
			await writeTicketRemark(
				ticketId,
				session.user.id,
				alreadyCancelled
					? `${orderName} was already cancelled in Shopify.`
					: `Cancelled ${orderName} in Shopify and refunded the original payment method.`,
				now,
			);
		}
		if (action.type === "escalate_to_human") {
			const sentToEmail =
				typeof executionResult.sentToEmail === "string"
					? executionResult.sentToEmail
					: null;
			const sentToName =
				typeof executionResult.sentToName === "string"
					? executionResult.sentToName
					: null;
			const adminLabel = sentToEmail
				? formatAssigneeWithEmail({ name: sentToName, email: sentToEmail })
				: "the selected admin";
			await writeTicketRemark(
				ticketId,
				session.user.id,
				`Escalation email sent to ${adminLabel}.`,
				now,
			);
		}
	}

	if (isActionType(action.type)) {
		await writeConfirmedActionReply({
			ticketId,
			actionId: action.id,
			actionType: action.type,
			now,
			payload,
			executionResult,
		});
	}

	revalidateTicketView(ticketId);
	return executionResult;
}

/** "Edit the reply" — overwrite the drafted reply before it goes out. */
export async function updateReplyDraft(
	ticketId: string,
	actionId: string,
	body: string,
) {
	await requireTicketEditor(ticketId);
	await upsertReplyDraft(ticketId, actionId, body, "user", new Date());
	revalidateTicketView(ticketId);
}

async function writeConfirmedActionReply(options: {
	ticketId: string;
	actionId: string;
	actionType: ActionType;
	now: Date;
	payload: Record<string, unknown>;
	executionResult: Record<string, unknown>;
}) {
	const overwrite =
		options.actionType === "issue_refund" ||
		options.actionType === "issue_replacement" ||
		options.actionType === "cancel_order" ||
		options.actionType === "send_tracking_info" ||
		options.actionType === "escalate_to_human";
	if (!overwrite) {
		const existing = await existingDraftBody(
			options.ticketId,
			options.actionId,
		);
		if (existing?.trim()) return;
	}
	if (
		options.actionType === "send_tracking_info" &&
		(await briefingDraftStandsWithoutTracking(
			options.ticketId,
			options.actionId,
		))
	) {
		return;
	}

	const body = await buildActionReplyDraft(
		options.ticketId,
		options.actionType,
		{
			refundAmount: refundAmountLabel(
				firstPositiveAmount(
					options.executionResult.refundAmount,
					options.payload.refundAmount,
				),
				options.executionResult.currencyCode,
			),
			replacementOrderName:
				typeof options.executionResult.replacementOrderName === "string"
					? options.executionResult.replacementOrderName
					: null,
			subscriptionOperation: null,
			subscriptionPlanName: null,
			subscriptionNextChargeAt: null,
			subscriptionAlreadyCancelled: false,
		},
	);
	await upsertReplyDraft(
		options.ticketId,
		options.actionId,
		body,
		"system",
		options.now,
	);
	// A template rewrite is no longer the untouched classifier draft. Stamp
	// it so a later briefing refresh does not replace the action the agent confirmed.
	await db
		.update(replies)
		.set({ originalBodyText: body })
		.where(
			and(
				eq(replies.ticketId, options.ticketId),
				eq(replies.actionId, options.actionId),
				eq(replies.status, "draft"),
				isNull(replies.originalBodyText),
			),
		);
}

async function briefingDraftStandsWithoutTracking(
	ticketId: string,
	actionId: string,
): Promise<boolean> {
	const [existing] = await db
		.select({ briefingId: replies.briefingId })
		.from(replies)
		.where(
			and(
				eq(replies.ticketId, ticketId),
				eq(replies.actionId, actionId),
				eq(replies.status, "draft"),
			),
		)
		.limit(1);
	if (!existing?.briefingId) return false;
	const ctx = await loadReplyContext(ticketId);
	return trackingPackages(ctx.order).length === 0;
}

async function existingDraftBody(
	ticketId: string,
	actionId: string,
): Promise<string | null> {
	const [existing] = await db
		.select({ bodyText: replies.bodyText })
		.from(replies)
		.where(
			and(
				eq(replies.ticketId, ticketId),
				eq(replies.actionId, actionId),
				eq(replies.status, "draft"),
			),
		)
		.limit(1);
	return existing?.bodyText ?? null;
}

async function upsertReplyDraft(
	ticketId: string,
	actionId: string,
	body: string,
	draftedBy: "user" | "system",
	now: Date,
) {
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
		return;
	}

	const [ticket] = await db
		.select({ customerEmail: tickets.customerEmail })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	if (!ticket) return;

	const [originatingEmail] = await db
		.select({ subject: emails.subject })
		.from(emails)
		.where(eq(emails.ticketId, ticketId))
		.limit(1);
	await db.insert(replies).values({
		ticketId,
		actionId,
		status: "draft",
		fromEmail: supportFromAddress().email,
		toEmail: ticket.customerEmail,
		subject: originatingEmail?.subject ?? null,
		bodyText: body,
		draftedBy,
	});
}

/** Rewrite the customer reply after a subscription change from the Recharge sidebar. */
export async function syncSubscriptionReplyDraft(
	ticketId: string,
	extras: {
		operation: SubscriptionReplyOperation;
		planName: string | null;
		nextChargeAt: string | null;
		alreadyCancelled?: boolean;
	},
) {
	await requireTicketEditor(ticketId);
	const [action] = await db
		.select({ id: actions.id })
		.from(actions)
		.where(
			and(
				eq(actions.ticketId, ticketId),
				eq(actions.type, "manage_subscription"),
			),
		)
		.orderBy(desc(actions.createdAt))
		.limit(1);
	if (!action) return;

	const body = await buildSubscriptionReply(await loadReplyContext(ticketId), {
		subscriptionOperation: extras.operation,
		subscriptionPlanName: extras.planName,
		subscriptionNextChargeAt: extras.nextChargeAt,
		subscriptionAlreadyCancelled: extras.alreadyCancelled === true,
	});
	await upsertReplyDraft(ticketId, action.id, body, "system", new Date());
}

async function buildActionReplyDraft(
	ticketId: string,
	actionType: ActionType,
	extras: {
		refundAmount: string | null;
		replacementOrderName: string | null;
		subscriptionOperation: SubscriptionOperation | null;
		subscriptionPlanName: string | null;
		subscriptionNextChargeAt: string | null;
		subscriptionAlreadyCancelled: boolean;
	},
): Promise<string> {
	const ctx = await loadReplyContext(ticketId);
	switch (actionType) {
		case "issue_refund":
			return buildRefundReply(ctx, extras.refundAmount);
		case "refund_to_store_credit":
			return buildRefundReply(ctx, extras.refundAmount);
		case "issue_replacement":
			return buildReplacementReply(ctx, extras.replacementOrderName);
		case "reship_order":
			return buildReplacementReply(ctx, extras.replacementOrderName);
		case "cancel_order":
			return buildCancelReply(ctx);
		case "change_shipping_address":
			return buildInfoReply(ctx);
		case "modify_order_items":
			return buildInfoReply(ctx);
		case "hold_fulfillment":
			return buildInfoReply(ctx);
		case "release_fulfillment_hold":
			return buildInfoReply(ctx);
		case "create_draft_order":
			return buildInfoReply(ctx);
		case "tag_order":
			return buildInfoReply(ctx);
		case "manage_subscription":
			return buildSubscriptionReply(ctx, extras);
		case "send_tracking_info":
			return buildTrackingReply(ctx);
		case "escalate_to_human":
			return buildEscalateReply(ctx);
		case "send_info_reply":
			return buildInfoReply(ctx);
		case "other":
			return buildOtherReply(ctx);
	}
}

type ReplyContext = {
	firstName: string;
	orderName: string | null;
	order: ShopifyOrder | null;
};

async function loadReplyContext(ticketId: string): Promise<ReplyContext> {
	const [ticket] = await db
		.select({
			customerName: tickets.customerName,
			customerEmail: tickets.customerEmail,
			orderId: tickets.orderId,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	const firstName = customerFirstName(
		ticket?.customerName ?? null,
		ticket?.customerEmail ?? "",
	);
	if (!ticket?.orderId) {
		return { firstName, orderName: null, order: null };
	}

	const order = await getOrderById(ticket.orderId).catch((err) => {
		console.error("[loadReplyContext] Shopify order lookup failed:", err);
		return null;
	});
	return {
		firstName,
		orderName: formatOrderName(order?.orderName ?? ticket.orderId),
		order,
	};
}

function buildRefundReply(ctx: ReplyContext, amount: string | null): string {
	const orderBit = ctx.orderName ? ` for your order ${ctx.orderName}` : "";
	const refundBit = amount
		? `I've issued a ${amount} refund${orderBit}.`
		: `I've issued your refund${orderBit}.`;
	return signedReply(ctx.firstName, [
		refundBit,
		"It should show back on the original payment method within 5–10 business days.",
		"Thanks for your patience — we're here if you have any other questions.",
	]);
}

function buildReplacementReply(
	ctx: ReplyContext,
	replacementOrderName: string | null,
): string {
	const original = ctx.orderName
		? `I'm sorry about the trouble with your order ${ctx.orderName}.`
		: "I'm sorry about the trouble with your order.";
	const created = replacementOrderName
		? `I've gone ahead and arranged a replacement for you at no extra cost (${replacementOrderName}).`
		: "I've gone ahead and arranged a replacement for you at no extra cost.";
	return signedReply(ctx.firstName, [
		original,
		created,
		"You'll get a confirmation email shortly with the new shipping details.",
	]);
}

function buildCancelReply(ctx: ReplyContext): string {
	const orderBit = ctx.orderName ? ` ${ctx.orderName}` : "";
	return signedReply(ctx.firstName, [
		`I've cancelled your order${orderBit} and issued a refund to the original payment method.`,
		"It should show back on the original payment method within 5–10 business days.",
		"Thanks for your patience — we're here if you have any other questions.",
	]);
}

type SubscriptionReplyOperation = SubscriptionOperation | "renew";

function buildSubscriptionReply(
	ctx: ReplyContext,
	extras: {
		subscriptionOperation: SubscriptionReplyOperation | null;
		subscriptionPlanName: string | null;
		subscriptionNextChargeAt: string | null;
		subscriptionAlreadyCancelled: boolean;
	},
): string {
	const plan = extras.subscriptionPlanName?.trim();
	const planBit = plan ? ` your ${plan} subscription` : " your subscription";
	const next = extras.subscriptionNextChargeAt
		? ` The next charge is scheduled for ${formatLongDate(extras.subscriptionNextChargeAt)}.`
		: "";
	if (!extras.subscriptionOperation) {
		return signedReply(ctx.firstName, [
			"Thanks for writing in about your subscription. I'll take care of the update.",
		]);
	}
	if (extras.subscriptionOperation === "pause") {
		return signedReply(ctx.firstName, [
			`I've paused${planBit}.${next}`,
			"Write us anytime if you'd like to resume it sooner or make another change.",
		]);
	}
	if (extras.subscriptionOperation === "renew") {
		return signedReply(ctx.firstName, [
			`I've renewed${planBit}.${next}`,
			"Write us anytime if you'd like to make another change.",
		]);
	}
	if (extras.subscriptionAlreadyCancelled) {
		return signedReply(ctx.firstName, [
			`${plan ? `Your ${plan} subscription` : "Your subscription"} is already cancelled, so you won't be charged again.`,
			"Thanks for being a puffin customer — we're here if you ever want to come back.",
		]);
	}
	return signedReply(ctx.firstName, [
		`I've cancelled${planBit}. You won't be charged again.`,
		"Thanks for being a puffin customer — we're here if you ever want to come back.",
	]);
}

function buildTrackingReply(ctx: ReplyContext): string {
	if (!ctx.orderName) {
		return signedReply(ctx.firstName, [
			"I looked this up, but I don't have a matching order with tracking yet. I'll follow up as soon as I have a tracking number for you.",
		]);
	}

	const packages = trackingPackages(ctx.order);
	if (packages.length === 0) {
		return signedReply(ctx.firstName, [
			`I looked up your order ${ctx.orderName} — a tracking number isn't available yet. I'll follow up as soon as it ships.`,
		]);
	}

	if (packages.length === 1) {
		const shipment = packages[0]!;
		const trackingLine = shipment.company
			? `Your order ${ctx.orderName} is on the way with ${shipment.company}. The tracking number is ${shipment.number}.`
			: `Your order ${ctx.orderName} is on the way. The tracking number is ${shipment.number}.`;
		const paragraphs = [trackingLine];
		if (shipment.url) {
			paragraphs.push(`You can track it here: ${shipment.url}`);
		}
		paragraphs.push("Let me know if you need anything else.");
		return signedReply(ctx.firstName, paragraphs);
	}

	const packageLines = packages.map((shipment) => {
		const label = [shipment.company, shipment.number].filter(Boolean).join(" ");
		return shipment.url ? `• ${label} — ${shipment.url}` : `• ${label}`;
	});
	return signedReply(ctx.firstName, [
		`Your order ${ctx.orderName} is on the way. Here are the tracking numbers:\n\n${packageLines.join("\n")}`,
		"Let me know if you need anything else.",
	]);
}

function buildEscalateReply(ctx: ReplyContext): string {
	const about = ctx.orderName ? ` regarding your order ${ctx.orderName}` : "";
	return signedReply(ctx.firstName, [
		`I've shared this with our management team${about}, and they'll follow up with you shortly.`,
	]);
}

function buildInfoReply(ctx: ReplyContext): string {
	const about = ctx.orderName ? ` about your order ${ctx.orderName}` : "";
	return signedReply(ctx.firstName, [
		`Thanks for reaching out${about}. Happy to help — let me know if you have any other questions.`,
	]);
}

function buildOtherReply(ctx: ReplyContext): string {
	const about = ctx.orderName ? ` about your order ${ctx.orderName}` : "";
	return signedReply(ctx.firstName, [
		`Thanks for reaching out${about}. I'm looking into this and will follow up shortly.`,
	]);
}

function signedReply(firstName: string, paragraphs: string[]): string {
	return [
		`Hi ${firstName},`,
		"",
		paragraphs.join("\n\n"),
		"",
		"Best,",
		"puffin Support",
	].join("\n");
}

function firstPositiveAmount(...values: unknown[]): number | null {
	for (const value of values) {
		const parsed =
			typeof value === "number"
				? value
				: typeof value === "string"
					? Number(value)
					: NaN;
		if (Number.isFinite(parsed) && parsed > 0) {
			return roundToCents(parsed);
		}
	}
	return null;
}

function refundAmountLabel(
	amount: unknown,
	currencyCode: unknown,
): string | null {
	const parsed = firstPositiveAmount(amount);
	if (parsed == null) return null;
	const currency =
		typeof currencyCode === "string" && /^[A-Z]{3}$/i.test(currencyCode)
			? currencyCode.toUpperCase()
			: "USD";
	return formatCurrency(parsed, currency);
}

function customerFirstName(customerName: string | null, email: string): string {
	const fromName = customerName?.trim().split(/[\s@]/)[0];
	if (fromName) return fromName;
	const fromEmail = email.trim().split(/[\s@]/)[0];
	return fromEmail || "there";
}

function formatOrderName(value: string): string {
	const trimmed = value.trim();
	if (!trimmed) return "your order";
	return trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
}

function trackingPackages(order: ShopifyOrder | null): Array<{
	number: string;
	company: string | null;
	url: string | null;
}> {
	if (!order) return [];
	return order.fulfillments.flatMap((fulfillment) =>
		fulfillment.tracking.flatMap((info) => {
			const number = info.number?.trim();
			if (!number) return [];
			return [
				{
					number,
					company: info.company?.trim() || null,
					url: info.url?.trim() || null,
				},
			];
		}),
	);
}

/** "Come back to this" — park the ticket until it should resurface. */
export async function deferTicket(ticketId: string) {
	const result = await setTicketStatus(ticketId, "snoozed");
	if (!result.ok) {
		throw new Error(result.error);
	}
}

async function executeShopifyResolution(
	ticketId: string,
	actionId: string,
	actionType: string,
	payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
	const [ticket] = await db
		.select({ orderId: tickets.orderId })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	if (!ticket?.orderId) {
		throw new Error("No matching Shopify order to refund, replace, or cancel.");
	}

	const order = await getOrderForResolution(ticket.orderId);
	if (!order) {
		throw new Error("This Shopify order could not be loaded.");
	}

	if (actionType === "cancel_order") {
		const result = await cancelShopifyOrder({
			order,
			note: `Cancelled from puffin support for ${order.name}`,
		});
		invalidateCachedOrder(ticket.orderId);
		return {
			cancelledOrderId: result.orderId,
			cancelledOrderName: result.orderName,
			alreadyCancelled: result.alreadyCancelled,
			jobId: result.jobId,
		};
	}

	const visibleCount = visibleResolutionItems(order).length;
	if (actionType === "issue_refund") {
		const quantities = parseItemQuantitySelections(
			payload,
			"refundItemQuantities",
			visibleCount,
		);
		const indexes = quantities
			? quantities.map((entry) => entry.index)
			: parseStoredIndexes(payload.refundItemIndexes, visibleCount, {
					allowEmpty: true,
				});
		const amount =
			typeof payload.refundAmount === "number"
				? payload.refundAmount
				: Number(payload.refundAmount);
		if (!Number.isFinite(amount) || amount <= 0) {
			throw new Error("Enter a refund amount greater than $0.00.");
		}

		// Phase 2: Validate refund against limits
		const { checkRefundLimits } = await import("@/lib/refund-validation");
		const orderTotal = Number(order.lineItems.reduce((sum, item) => {
			const price = Number(item.price ?? 0);
			return sum + (price * item.quantity);
		}, 0));
		const validation = await checkRefundLimits(amount, orderTotal);
		if (!validation.ok) {
			throw new Error(validation.message);
		}

		const result = await refundSelectedItems({
			order,
			itemIndexes: indexes,
			itemQuantities: quantities,
			amount: clampRefundAmount(amount),
			includeShipping: payload.includeShipping !== false,
			includeDiscount: payload.includeDiscount !== false,
			note: `Refund issued from puffin support for ${order.name}`,
			idempotencyKey: actionId,
		});
		invalidateCachedOrder(ticket.orderId);
		return {
			refundId: result.refundId,
			refundAmount: result.amount,
			currencyCode: result.currencyCode,
		};
	}

	if (actionType === "refund_to_store_credit") {
		const amount =
			typeof payload.refundAmount === "number"
				? payload.refundAmount
				: Number(payload.refundAmount);
		if (!Number.isFinite(amount) || amount <= 0) {
			throw new Error("Enter a store credit amount greater than $0.00.");
		}

		// Phase 2: Validate refund against limits (store credit counts as refund)
		const { checkRefundLimits } = await import("@/lib/refund-validation");
		const orderTotal = Number(order.lineItems.reduce((sum, item) => {
			const price = Number(item.price ?? 0);
			return sum + (price * item.quantity);
		}, 0));
		const validation = await checkRefundLimits(amount, orderTotal);
		if (!validation.ok) {
			throw new Error(validation.message);
		}

		const { refundToStoreCredit } = await import("@/lib/shopify/extended-actions");
		const result = await refundToStoreCredit({
			order,
			amount: clampRefundAmount(amount),
			note: `Store credit issued from puffin support for ${order.name}`,
		});
		invalidateCachedOrder(ticket.orderId);
		return {
			giftCardId: result.giftCardId,
			giftCardCode: result.code,
			refundAmount: result.amount,
			currencyCode: result.currencyCode,
		};
	}

	if (actionType === "reship_order") {
		// Use replacementItemQuantities key for consistency with the data structure
		const quantities = parseItemQuantitySelections(
			payload,
			"replacementItemQuantities",
			visibleCount,
		);
		const indexes = quantities
			? quantities.map((entry) => entry.index)
			: parseStoredIndexes(payload.replacementItemIndexes ?? payload.reshipItemIndexes, visibleCount);
		
		const { reshipOrder } = await import("@/lib/shopify/extended-actions");
		const result = await reshipOrder({
			order,
			itemIndexes: indexes,
			note: `Reshipment from puffin support for ${order.name}`,
		});
		invalidateCachedOrder(ticket.orderId);
		return {
			reshipOrderId: result.orderId,
			reshipOrderName: result.orderName,
			statusPageUrl: result.statusPageUrl,
		};
	}

	if (actionType === "change_shipping_address") {
		const newAddress = payload.shippingAddress;
		if (!newAddress || typeof newAddress !== "object") {
			throw new Error("Shipping address is required.");
		}

		const { changeShippingAddress } = await import("@/lib/shopify/extended-actions");
		const result = await changeShippingAddress({
			orderId: ticket.orderId,
			newAddress: newAddress as any,
		});
		invalidateCachedOrder(ticket.orderId);
		return {
			orderId: result.orderId,
			orderName: result.orderName,
		};
	}

	if (actionType === "modify_order_items") {
		const modifications = payload.modifications;
		if (!Array.isArray(modifications)) {
			throw new Error("Order modifications are required.");
		}

		const { modifyOrderItems } = await import("@/lib/shopify/extended-actions");
		const result = await modifyOrderItems({
			orderId: ticket.orderId,
			modifications: modifications as any,
			note: `Order items modified from puffin support for ${order.name}`,
		});
		invalidateCachedOrder(ticket.orderId);
		return {
			orderId: result.orderId,
			orderName: result.orderName,
		};
	}

	if (actionType === "hold_fulfillment") {
		const reason = typeof payload.reason === "string" ? payload.reason : "On hold per customer request";

		const { holdFulfillment } = await import("@/lib/shopify/extended-actions");
		const result = await holdFulfillment({
			orderId: ticket.orderId,
			reason,
		});
		return {
			fulfillmentId: result.fulfillmentId,
			status: result.status,
		};
	}

	if (actionType === "release_fulfillment_hold") {
		const { releaseFulfillmentHold } = await import("@/lib/shopify/extended-actions");
		const result = await releaseFulfillmentHold({
			orderId: ticket.orderId,
		});
		return {
			fulfillmentId: result.fulfillmentId,
			status: result.status,
		};
	}

	if (actionType === "create_draft_order") {
		const lineItems = payload.lineItems;
		if (!Array.isArray(lineItems)) {
			throw new Error("Line items are required for draft order.");
		}

		const email = typeof payload.customerEmail === "string" ? payload.customerEmail : order.email;
		if (!email) {
			throw new Error("Customer email is required for draft order.");
		}

		const { createDraftOrderWithPayment } = await import("@/lib/shopify/extended-actions");
		const result = await createDraftOrderWithPayment({
			customerId: order.customerId,
			lineItems: lineItems as any,
			note: `Draft order created from puffin support`,
			email,
		});
		return {
			draftOrderId: result.draftOrderId,
			draftOrderName: result.draftOrderName,
			invoiceUrl: result.invoiceUrl,
		};
	}

	if (actionType === "tag_order") {
		const tags = payload.tags;
		if (!Array.isArray(tags) || tags.length === 0) {
			throw new Error("At least one tag is required.");
		}

		const { tagOrder } = await import("@/lib/shopify/extended-actions");
		const result = await tagOrder({
			orderId: ticket.orderId,
			tags: tags as string[],
		});
		return {
			orderId: result.orderId,
			tags: result.tags,
		};
	}

	// Fallback to existing replacement logic
	const quantities = parseItemQuantitySelections(
		payload,
		"replacementItemQuantities",
		visibleCount,
	);
	const indexes = quantities
		? quantities.map((entry) => entry.index)
		: parseStoredIndexes(payload.replacementItemIndexes, visibleCount);
	const result = await createReplacementOrder({
		order,
		itemIndexes: indexes,
		itemQuantities: quantities,
		note: `Complimentary replacement for ${order.name}`,
	});
	invalidateCachedOrder(ticket.orderId);
	return {
		replacementOrderId: result.orderId,
		replacementOrderName: result.orderName,
		statusPageUrl: result.statusPageUrl,
	};
}

function fullLineSelections(itemIndexes: number[]): ItemQuantitySelection[] {
	return itemIndexes.map((index) => ({
		index,
		quantity: Number.MAX_SAFE_INTEGER,
	}));
}

function normalizeQuantitySelections(
	lineItems: ShopifyLineItem[],
	selections: ItemQuantitySelection[],
	mode: "refund" | "replace",
): ItemQuantitySelection[] {
	const byIndex = new Map<number, number>();
	for (const entry of selections) {
		if (!Number.isInteger(entry.index) || entry.index < 0) continue;
		if (!Number.isInteger(entry.quantity) || entry.quantity <= 0) continue;
		byIndex.set(entry.index, entry.quantity);
	}

	return [...byIndex.entries()]
		.filter(([index]) => index < lineItems.length)
		.sort((a, b) => a[0] - b[0])
		.flatMap(([index, quantity]) => {
			const item = lineItems[index];
			if (!item) return [];
			const max =
				mode === "refund"
					? refundableUnitCount(item)
					: Math.max(0, item.quantity);
			const clamped = clampUnitQuantity(quantity, max);
			return clamped > 0 ? [{ index, quantity: clamped }] : [];
		});
}

function scaledLineTotal(
	item: ShopifyLineItem,
	quantity: number,
	mode: "refund" | "replace",
): number {
	const full = lineItemTotal(item);
	const max =
		mode === "refund" ? refundableUnitCount(item) : Math.max(0, item.quantity);
	if (full <= 0 || max <= 0 || quantity <= 0) return 0;
	if (quantity >= max) return full;
	return roundToCents(full * (quantity / max));
}

function parseStoredIndexes(
	raw: unknown,
	itemCount: number,
	options?: { allowEmpty?: boolean },
): number[] {
	if (!Array.isArray(raw)) {
		return Array.from({ length: itemCount }, (_, index) => index);
	}
	const indexes = [
		...new Set(
			raw.filter(
				(value): value is number =>
					typeof value === "number" &&
					Number.isInteger(value) &&
					value >= 0 &&
					value < itemCount,
			),
		),
	].sort((a, b) => a - b);
	if (indexes.length === 0 && !options?.allowEmpty) {
		throw new Error("Select at least one item.");
	}
	return indexes;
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
		const previousLabel = issueSummaryLabel(
			event.previousType ?? null,
			category,
		);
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
