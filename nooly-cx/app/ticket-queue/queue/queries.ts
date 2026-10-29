import { and, asc, eq, ilike, inArray, isNotNull, isNull, max, or, sql } from "drizzle-orm";
import type { TicketViewFilter } from "./ticket-view-filters";
import { ticketViewWhere } from "./ticket-view-query";
import { threadsInOpenSection } from "../open-mail/mail-scope";
import { getOrderUpdateCount } from "../order-updates/queries";
import { cache } from "react";
import { db } from "@/db";
import { actions, attachments, emails, replies, tickets, users, type Action } from "@/db/schema";
import { auth } from "@/lib/auth";
import {
	findCustomerByEmail,
	type ShopifyCustomer,
	type ShopifyMailingAddress,
} from "@/lib/shopify/customers";
import {
	findOrderIdsByNumber,
	findOrdersByEmail,
	getOrderById,
	hasFreshOrder,
	getOrderSummariesByIds,
	type ShopifyLineItem,
	type ShopifyOrder,
	type ShopifyShippingAddress,
} from "@/lib/shopify/orders";
import {
	isPauseMonths,
	isRechargeConfigured,
	isSubscriptionOperation,
	listSubscriptionsByEmail,
	subscriptionPlanName,
	type RechargeSubscription,
} from "@/lib/recharge/subscriptions";
import { parseItemQuantitySelections } from "@/lib/shopify/line-quantity";
import { getObjectUrl } from "@/lib/s3/client";
import {
	isSupportFromEmail,
	isSyntheticGmailThreadId,
} from "@/lib/gmail/send-reply";
import { gmailThreadUrl } from "@/lib/gmail/thread-url";
import { omitPreviousMessageTimestamp, stripQuotedHtml } from "@/lib/gmail/strip-quoted";
import { syncGmailThread } from "@/lib/gmail/sync-thread";
import {
	invalidateTicketReadCache,
	readTicketThreadCached,
} from "../_shared/ticket-read-cache";
import {
	ACTION_APPROVAL_DESCRIPTIONS,
	ACTION_TYPE_LABELS,
	TICKET_CATEGORY_LABELS,
	isActionType,
	isShopifyResolutionAction,
	isSubscriptionAction,
	type ActionType,
} from "../_shared/action-types";
import {
	formatAssigneeWithEmail,
	formatCurrency,
	formatCustomerSince,
	formatInitials,
	formatLongDate,
	formatRelativeDaysAgo,
	formatShopifyStatus,
	getLatestMessage,
	getQuotedPreviousMessage,
} from "../_shared/format";
import { parseTicketRemarks } from "../_shared/remarks";
import {
	shopifyAdminCustomerUrl,
	shopifyAdminOrderUrl,
	toOrder,
	type Order,
} from "../_shared/shopify-order";
import {
	type CustomerLastResolution,
	type CustomerProfile,
	type CustomerStandingTone,
	type CustomerSubscription,
	type OrderTrackingShipment,
	type RechargeSubscriptionSummary,
	type QueueStatus,
	type QueueTicketItem,
	type QueueSort,
	type QueueView,
	type TicketAlertSnapshot,
	type TicketAssignee,
	type TicketDetail,
	type TicketOrderResolution,
	type TicketOrderSummary,
	type ThreadRich,
	type TicketThreadAttachment,
	type TicketThreadMessage,
	isTicketView,
} from "../_shared/queue-types";

/**
 * ── ADAPT THIS FILE TO YOUR SCHEMA ──────────────────────────────────────
 * This mirrors your original `getTicketsForList`, extended for the two-pane
 * mockup. A few fields the mockup needs (message body, matched order,
 * detected-reason copy, the "what happens when you approve" narrative,
 * the reply draft) aren't in the six-table schema from our earlier pass,
 * so they're marked below with TODO. Everything degrades gracefully
 * (renders an empty/omitted state) until those columns exist — nothing
 * here is fabricated data, just clearly-flagged placeholders.
 * ─────────────────────────────────────────────────────────────────────────
 */

const NOOLY_WROTE_HEADER =
	/^On .+ Nooly Syrup\s*<hello@drinknooly\.com>\s*wrote:\s*$/im;

function normalizeMessageText(value: string): string {
	return value.replace(/\s+/g, " ").trim().toLowerCase();
}

/** True when two bodies are the same email, allowing small quote/format differences. */
function textsOverlap(a: string, b: string): boolean {
	const left = normalizeMessageText(a);
	const right = normalizeMessageText(b);
	if (!left || !right) return false;
	if (left === right) return true;

	const [shorter, longer] =
		left.length <= right.length ? [left, right] : [right, left];
	// Shared closings (the support signature) are not enough to call them the same email.
	if (shorter.length < 40) {
		return longer.includes(shorter) && shorter.length / longer.length > 0.6;
	}
	return longer.includes(shorter.slice(0, 80));
}

function stripQuotedReplyLines(body: string): string {
	const withoutTimestamp = omitPreviousMessageTimestamp(body);
	const headerMatch = NOOLY_WROTE_HEADER.exec(withoutTimestamp);
	const withoutNoolyQuote = headerMatch
		? withoutTimestamp.slice(0, headerMatch.index)
		: withoutTimestamp;
	return withoutNoolyQuote
		.split(/\r?\n/)
		.filter((line) => !line.trimStart().startsWith(">"))
		.join("\n")
		.trim();
}

function pickPendingAction<T extends { status: string }>(actions: T[]): T | null {
	const pending = actions.find((action) => action.status === "pending_approval");
	return pending ?? actions[0] ?? null;
}

function asActionType(value: string | null | undefined): ActionType | null {
	return value && isActionType(value) ? value : null;
}

function toQueueStatus(pendingAction: { status: string; type: string } | null): QueueStatus {
	if (pendingAction?.status === "pending_approval") return "needs_you";
	if (pendingAction?.type === "escalate_to_human") return "needs_you";
	if (pendingAction?.type === "send_info_reply" || pendingAction?.type === "send_tracking_info") {
		return "reply_only";
	}
	return "waiting";
}

function toApprovalOutcome(
	actionType: ActionType | null,
	orderMatched: boolean,
	refundAmount: number | null,
	orderTotal: number | null,
	escalateTo: TicketAssignee | null = null,
): TicketDetail["approvalOutcome"] {
	const warning = orderMatched
		? null
		: {
				title: "No order match",
				subtitle: "Confirm the customer manually",
				why: "We couldn't confidently match this ticket to a Shopify order.",
			};

	if (!actionType) {
		return {
			headline: "No action awaiting approval",
			description: ["Choose an action to continue."],
			warning,
		};
	}

	if (actionType === "issue_refund") {
		const amount = refundAmount ?? orderTotal;
		const refundLine =
			amount == null
				? "A refund will be issued on the matched Shopify order."
				: amount === 0
					? "A $0.00 refund will be recorded — confirm this is intentional."
					: orderTotal != null && amount === orderTotal
						? `A full refund of ${formatCurrency(amount)} will be issued on the matched Shopify order.`
						: `A ${formatCurrency(amount)} refund will be issued on the matched Shopify order.`;
		return {
			headline: ACTION_TYPE_LABELS[actionType],
			description: [refundLine, "Then we'll send the reply above."],
			warning,
		};
	}

	if (actionType === "escalate_to_human") {
		return {
			headline: ACTION_TYPE_LABELS[actionType],
			description: escalateTo
				? [
						`This ticket will be assigned to ${formatAssigneeWithEmail(escalateTo)}.`,
						"We'll email them the ticket details for management attention.",
					]
				: ACTION_APPROVAL_DESCRIPTIONS[actionType],
			warning,
		};
	}

	return {
		headline: ACTION_TYPE_LABELS[actionType],
		description: ACTION_APPROVAL_DESCRIPTIONS[actionType],
		warning,
	};
}

function roundToCents(value: number): number {
	return Math.round(value * 100) / 100;
}

function parseEscalateToUserId(payload: unknown): string | null {
	if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
		return null;
	}
	const id = (payload as { escalateToUserId?: unknown }).escalateToUserId;
	return typeof id === "string" && id.length > 0 ? id : null;
}

function parseItemIndexes(
	payload: unknown,
	key: "refundItemIndexes" | "replacementItemIndexes",
	itemCount: number,
): number[] | null {
	if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
		return null;
	}
	const raw = (payload as Record<string, unknown>)[key];
	if (!Array.isArray(raw)) return null;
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
	return indexes;
}

function parseRefundAmount(payload: unknown, orderTotal: number | null): number | null {
	if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
		return null;
	}
	const record = payload as { refundAmount?: unknown; refundPercent?: unknown };
	const rawAmount = record.refundAmount;
	const parsedAmount =
		typeof rawAmount === "number"
			? rawAmount
			: typeof rawAmount === "string"
				? Number(rawAmount)
				: NaN;
	if (Number.isFinite(parsedAmount)) {
		return Math.max(0, roundToCents(parsedAmount));
	}
	if (typeof record.refundPercent === "number" && Number.isFinite(record.refundPercent) && orderTotal != null) {
		const percent = Math.min(100, Math.max(0, record.refundPercent));
		return Math.max(0, roundToCents((orderTotal * percent) / 100));
	}
	return null;
}

function parseIncludeShipping(payload: unknown): boolean | null {
	if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
		return null;
	}
	const value = (payload as { includeShipping?: unknown }).includeShipping;
	return typeof value === "boolean" ? value : null;
}

function parseIncludeDiscount(payload: unknown): boolean | null {
	if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
		return null;
	}
	const value = (payload as { includeDiscount?: unknown }).includeDiscount;
	return typeof value === "boolean" ? value : null;
}

function parseSubscriptionSelection(payload: unknown): {
	subscriptionId: number | null;
	operation: "pause" | "cancel" | null;
	pauseMonths: 1 | 2 | 3 | null;
} {
	if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
		return { subscriptionId: null, operation: null, pauseMonths: null };
	}
	const record = payload as {
		subscriptionId?: unknown;
		operation?: unknown;
		pauseMonths?: unknown;
	};
	const rawId =
		typeof record.subscriptionId === "number"
			? record.subscriptionId
			: typeof record.subscriptionId === "string"
				? Number(record.subscriptionId)
				: NaN;
	return {
		subscriptionId: Number.isInteger(rawId) && rawId > 0 ? rawId : null,
		operation: isSubscriptionOperation(record.operation)
			? record.operation
			: null,
		pauseMonths: isPauseMonths(record.pauseMonths) ? record.pauseMonths : null,
	};
}

function asRecord(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		return {};
	}
	return value as Record<string, unknown>;
}

function asNonEmptyString(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

function toOrderResolutions(ticketActions: Action[]): TicketOrderResolution[] {
	const rows: TicketOrderResolution[] = [];
	for (const action of ticketActions) {
		if (!isShopifyResolutionAction(action.type)) continue;
		const executed = Boolean(action.executedAt);
		const failed = Boolean(action.failureReason) && !executed;
		if (!executed && !failed) continue;

		const result = asRecord(action.executionResult);
		const amountRaw = result.refundAmount;
		const amountNum =
			typeof amountRaw === "number"
				? amountRaw
				: typeof amountRaw === "string"
					? Number(amountRaw)
					: NaN;
		const currency = asNonEmptyString(result.currencyCode) ?? "USD";
		const amount =
			action.type === "issue_refund" && Number.isFinite(amountNum)
				? formatCurrency(amountNum, currency)
				: null;
		const replacementOrderName = asNonEmptyString(result.replacementOrderName);
		const replacementOrderId = asNonEmptyString(result.replacementOrderId);
		const cancelledOrderName = asNonEmptyString(result.cancelledOrderName);
		const alreadyCancelled = result.alreadyCancelled === true;

		let summary = ACTION_TYPE_LABELS[action.type];
		if (action.type === "issue_refund") {
			summary = amount
				? `Refunded ${amount} in Shopify`
				: "Refund issued in Shopify";
		} else if (action.type === "issue_replacement") {
			summary = replacementOrderName
				? `Replacement ${replacementOrderName} created`
				: "Replacement order created";
		} else if (action.type === "cancel_order") {
			const name = cancelledOrderName ?? "the order";
			summary = alreadyCancelled
				? `${name} was already cancelled in Shopify`
				: `Cancelled ${name} in Shopify`;
		}

		rows.push({
			id: action.id,
			type: action.type,
			status: executed ? "done" : "failed",
			executedAt: action.executedAt?.toISOString() ?? null,
			summary,
			amount,
			replacementOrderName,
			replacementAdminUrl: replacementOrderId
				? shopifyAdminOrderUrl(replacementOrderId)
				: null,
			failureReason: action.failureReason ?? null,
		});
	}
	return rows;
}

function toTags(
	ticket: { category: string | null },
	pendingAction: { type: string } | null,
): string[] {
	const tags: string[] = [];
	if (ticket.category) {
		tags.push(TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category);
	}
	if (pendingAction) {
		const type = asActionType(pendingAction.type);
		tags.push((type && ACTION_TYPE_TAG_LABELS[type]) ?? pendingAction.type);
	}
	return tags;
}

/** One queue row is a single truncated line; the RSC payload only needs that prefix. */
const QUEUE_PREVIEW_CHARS = 160;

function ticketPreview(
	aiSummary: string | null | undefined,
	message: string | null | undefined,
): string | null {
	const summary = aiSummary?.replace(/\s+/g, " ").trim();
	const body = summary || message?.replace(/\s+/g, " ").trim() || "";
	if (!body) return null;
	return body.length > QUEUE_PREVIEW_CHARS
		? body.slice(0, QUEUE_PREVIEW_CHARS)
		: body;
}

// Short, list-row-friendly phrasing for each action type. Feel free to
// merge this into ACTION_TYPE_LABELS in action-types.ts if you'd rather
// keep one source of truth.
const ACTION_TYPE_TAG_LABELS: Partial<Record<ActionType, string>> = {
	issue_refund: "Issue refund",
	issue_replacement: "Send replacement",
	cancel_order: "Cancel order",
	manage_subscription: "Manage subscription",
	send_tracking_info: "Send tracking",
	send_info_reply: "Send info reply",
	escalate_to_human: "Send to you",
};

export async function getAssignableUsers(): Promise<TicketAssignee[]> {
	const { assignableUsers } = await getQueueStaff();
	return assignableUsers;
}

export async function getAdminUsers(): Promise<TicketAssignee[]> {
	const { admins } = await getQueueStaff();
	return admins;
}

export const getQueueStaff = cache(async (): Promise<{
	assignableUsers: TicketAssignee[];
	admins: TicketAssignee[];
}> => {
	const rows = await db
		.select({
			id: users.id,
			name: users.name,
			email: users.email,
			role: users.role,
		})
		.from(users)
		.where(inArray(users.status, ["active", "invited"]))
		.orderBy(asc(users.email));

	return {
		assignableUsers: rows.map(({ id, name, email }) => ({ id, name, email })),
		admins: rows
			.filter((row) => row.role === "admin")
			.map(({ id, name, email }) => ({ id, name, email })),
	};
});

export const getSidebarViewCounts = cache(async (): Promise<{
	open: number;
	snoozed: number;
	closed: number;
	orderUpdates: number;
}> => {
	// Open matches the inbox: unfiled mail plus unassigned open tickets.
	const [openRow, snoozedRow, closedRow, filedSnoozedRow, filedClosedRow, orderUpdates] =
		await Promise.all([
		db
			.select({
				count: sql<number>`count(distinct ${emails.gmailThreadId})::int`,
			})
			.from(emails)
			.where(threadsInOpenSection(sql`${emails.gmailThreadId}`)),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(tickets)
			.where(eq(tickets.status, "snoozed")),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(tickets)
			.where(eq(tickets.status, "closed")),
		db
			.select({
				count: sql<number>`count(distinct ${emails.gmailThreadId})::int`,
			})
			.from(emails)
			.where(
				and(
					eq(emails.queueStatus, "snoozed"),
					sql`NOT EXISTS (
						SELECT 1 FROM tickets
						WHERE tickets.gmail_thread_id = ${emails.gmailThreadId}
					)`,
				),
			),
		db
			.select({
				count: sql<number>`count(distinct ${emails.gmailThreadId})::int`,
			})
			.from(emails)
			.where(
				and(
					eq(emails.queueStatus, "closed"),
					sql`NOT EXISTS (
						SELECT 1 FROM tickets
						WHERE tickets.gmail_thread_id = ${emails.gmailThreadId}
					)`,
				),
			),
		getOrderUpdateCount(),
	]);

	return {
		open: openRow[0]?.count ?? 0,
		snoozed: (snoozedRow[0]?.count ?? 0) + (filedSnoozedRow[0]?.count ?? 0),
		closed: (closedRow[0]?.count ?? 0) + (filedClosedRow[0]?.count ?? 0),
		orderUpdates,
	};
});

/** Ticket totals for each assignee, matching the Team queue (any status). */
export const getAssigneeTicketCounts = cache(async (): Promise<Record<string, number>> => {
	const rows = await db
		.select({
			assignedTo: tickets.assignedTo,
			count: sql<number>`count(*)::int`,
		})
		.from(tickets)
		.where(isNotNull(tickets.assignedTo))
		.groupBy(tickets.assignedTo);

	const counts: Record<string, number> = {};
	for (const row of rows) {
		if (row.assignedTo) counts[row.assignedTo] = row.count ?? 0;
	}
	return counts;
});

export const getTicketAlertSnapshot = cache(async (): Promise<TicketAlertSnapshot | null> => {
	const session = await auth();
	const userId = session?.user?.id;
	if (!session?.hasAccess || !userId) return null;

	try {
		return await loadTicketAlertSnapshot(userId);
	} catch (error) {
		// A new socket to the Neon pooler sometimes dies during handshake.
		// The next checkout uses a fresh connection and usually succeeds.
		if (!isTransientConnectionError(error)) throw error;
		return loadTicketAlertSnapshot(userId);
	}
});

async function loadTicketAlertSnapshot(userId: string): Promise<TicketAlertSnapshot> {
	// One connection at a time. Promise.all checked out two clients per poll,
	// and the extra handshake is what times out when the pooler is slow.
	const openRows = await db
		.select({ id: tickets.id })
		.from(tickets)
		.where(and(eq(tickets.status, "open"), isNull(tickets.assignedTo)));
	const myRows = await db
		.select({
			id: tickets.id,
			latestInboundAt: max(emails.receivedAt),
		})
		.from(tickets)
		.leftJoin(emails, eq(emails.ticketId, tickets.id))
		.where(
			and(
				eq(tickets.assignedTo, userId),
				inArray(tickets.status, ["open", "snoozed"]),
			),
		)
		.groupBy(tickets.id);

	return {
		userId,
		openTicketIds: openRows.map((row) => row.id),
		myTickets: myRows.map((row) => ({
			id: row.id,
			latestInboundAt: toIsoTimestamp(row.latestInboundAt),
		})),
	};
}

function isTransientConnectionError(error: unknown): boolean {
	const seen = new Set<unknown>();
	let current: unknown = error;
	while (current && typeof current === "object" && !seen.has(current)) {
		seen.add(current);
		const message = current instanceof Error ? current.message : "";
		if (
			/connection timeout|Connection terminated|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|timeout exceeded when trying to connect/i.test(
				message,
			)
		) {
			return true;
		}
		current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
	}
	return false;
}

function toIsoTimestamp(value: Date | string | null | undefined): string | null {
	if (!value) return null;
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const TICKET_UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COMPLETE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type TicketSearch =
	| { kind: "email"; email: string; exact: boolean }
	| {
			kind: "lookup";
			ticketExact: string | null;
			ticketPrefix: string | null;
			orderNumber: string | null;
	  };

function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Ticket id (UUID or NOOLY-CX prefix), email, or Shopify order number. */
function parseTicketSearch(raw: string): TicketSearch | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;
	const lower = trimmed.toLowerCase();

	if (lower.includes("@")) {
		if (lower.replace(/@/g, "").length < 2) return null;
		return {
			kind: "email",
			email: lower,
			exact: COMPLETE_EMAIL_RE.test(lower),
		};
	}

	const withoutLabel = lower.replace(/^nooly-cx-/, "");
	const ticketExact = TICKET_UUID_RE.test(withoutLabel) ? withoutLabel : null;
	const ticketPrefix =
		!ticketExact && /^[0-9a-f]{4,8}$/.test(withoutLabel) ? withoutLabel : null;
	const orderBody = withoutLabel.replace(/^#/, "").replace(/\s+/g, "");
	const orderNumber = /^\d+$/.test(orderBody) ? orderBody : null;

	if (!ticketExact && !ticketPrefix && !orderNumber) return null;
	return { kind: "lookup", ticketExact, ticketPrefix, orderNumber };
}

export const getQueueTickets = cache(async (
	view: QueueView = "open",
	sort: QueueSort = "newest",
	search?: string,
	criteria?: TicketViewFilter | null,
): Promise<QueueTicketItem[]> => {
	const parsed = search ? parseTicketSearch(search) : null;
	const needsUser =
		!parsed &&
		(criteria ? criteria.assigned_to === "me" : view === "mine");
	const currentUserId = needsUser ? (await auth())?.user?.id : undefined;
	if (!parsed && needsUser && !currentUserId) {
		return [];
	}
	if (search?.trim() && !parsed) {
		return [];
	}

	let shopifyOrderIds: string[] = [];
	if (
		parsed?.kind === "lookup" &&
		parsed.orderNumber &&
		parsed.orderNumber.length <= 8
	) {
		try {
			shopifyOrderIds = await findOrderIdsByNumber(parsed.orderNumber);
		} catch (err) {
			console.error("[getQueueTickets] Shopify order number lookup failed:", err);
		}
	}

	const rows = await db.query.tickets.findMany({
		columns: {
			id: true,
			customerName: true,
			customerEmail: true,
			openedAt: true,
			orderId: true,
			category: true,
			status: true,
			assignedTo: true,
			aiSummary: true,
		},
		extras: {
			// Queue rows only render a one-line preview, so don't pull the full body.
			messagePreview: sql<string | null>`left(${tickets.message}, 500)`.as(
				"message_preview",
			),
		},
		where: (tickets, { and, eq, isNull }) => {
			if (parsed?.kind === "email") {
				const pattern = `%${escapeLike(parsed.email)}%`;
				return parsed.exact
					? or(
							sql`lower(${tickets.customerEmail}) = ${parsed.email}`,
							sql`lower(${tickets.shopifyCustomerEmail}) = ${parsed.email}`,
						)
					: or(
							ilike(tickets.customerEmail, pattern),
							ilike(tickets.shopifyCustomerEmail, pattern),
						);
			}
			if (parsed?.kind === "lookup") {
				const conditions = [];
				if (parsed.ticketExact) {
					conditions.push(eq(tickets.id, parsed.ticketExact));
				}
				if (parsed.ticketPrefix) {
					conditions.push(
						sql`cast(${tickets.id} as text) ilike ${`${parsed.ticketPrefix}%`}`,
					);
				}
				if (parsed.orderNumber) {
					const ids = [
						...new Set([parsed.orderNumber, ...shopifyOrderIds]),
					];
					conditions.push(inArray(tickets.orderId, ids));
				}
				return conditions.length === 0 ? sql`false` : or(...conditions);
			}
			if (criteria) {
				return ticketViewWhere(criteria, currentUserId ?? null);
			}
			if (view === "mine") {
				return and(
					eq(tickets.assignedTo, currentUserId as string),
					inArray(tickets.status, ["open", "snoozed"]),
				);
			}
			if (view === "open") {
				return and(eq(tickets.status, "open"), isNull(tickets.assignedTo));
			}
			if (view === "order-updates") {
				return sql`false`;
			}
			return eq(tickets.status, view);
		},
		orderBy: (tickets, { asc, desc }) => {
			if (sort === "oldest") return [asc(tickets.openedAt)];
			if (sort === "updated") return [desc(tickets.updatedAt)];
			return [desc(tickets.openedAt)];
		},
		with: {
			assignee: {
				columns: { id: true, name: true, email: true },
			},
			actions: {
				columns: { type: true, status: true, createdAt: true },
				orderBy: (actions, { desc }) => [desc(actions.createdAt)],
			},
		},
	});

	const orderIds = [
		...new Set(
			rows
				.map((ticket) => ticket.orderId?.trim())
				.filter((orderId): orderId is string => Boolean(orderId)),
		),
	];
	const orderSummaries =
		orderIds.length === 0
			? new Map<string, { total: number | null; itemCount: number }>()
			: await getOrderSummariesByIds(orderIds).catch((err) => {
					console.error("[getQueueTickets] Shopify order summaries failed:", err);
					return new Map<string, { total: number | null; itemCount: number }>();
				});

	const items: QueueTicketItem[] = rows.map((ticket) => {
		const pendingAction = pickPendingAction(ticket.actions);
		const orderMatched = Boolean(ticket.orderId);

		return {
			id: ticket.id,
			ticketNumber: `NOOLY-CX-${ticket.id.slice(0, 5)}`,
			ticketStatus: isTicketView(ticket.status) ? ticket.status : "open",
			customerName: ticket.customerName,
			customerEmail: ticket.customerEmail,
			receivedAt: ticket.openedAt.toISOString(),
			queueStatus: toQueueStatus(pendingAction),
			assignedTo: ticket.assignee
				? {
						id: ticket.assignee.id,
						name: ticket.assignee.name,
						email: ticket.assignee.email,
					}
				: null,
			orderMatched,
			hasWarning: !orderMatched,
			tags: toTags(ticket, pendingAction),
			aiSummary: ticketPreview(ticket.aiSummary, ticket.messagePreview),
			orderTotal: ticket.orderId
				? (orderSummaries.get(ticket.orderId)?.total ?? null)
				: null,
			orderItemCount: ticket.orderId
				? (orderSummaries.get(ticket.orderId)?.itemCount ?? null)
				: null,
			selectedActionType: asActionType(pendingAction?.type),
		};
	});

	return items;
});

function toOrderSummary(order: ShopifyOrder | null | undefined): TicketOrderSummary {
	if (!order) return null;

	const status =
		order.fulfillmentStatus ?? order.financialStatus ?? "unknown";
	const parsedTotal = order.total == null ? NaN : Number(order.total);

	return {
		orderNumber: order.orderName.replace(/^#/, ""),
		status: status.replace(/_/g, " "),
		total: Number.isFinite(parsedTotal) ? parsedTotal : null,
		contents: order.lineItems
			.filter((item) => Boolean(item.name?.trim()))
			.map((item) => {
				const price = Number(item.price);
				return {
					name: item.name.trim(),
					quantity: item.quantity ?? 1,
					price: Number.isFinite(price) ? price : null,
				};
			}),
		tracking: toTrackingShipments(order),
	};
}

function toTrackingShipments(order: ShopifyOrder): OrderTrackingShipment[] {
	const shipments = order.fulfillments.flatMap((fulfillment) => {
		const status =
			formatShopifyStatus(fulfillment.displayStatus) ??
			(fulfillment.status === "success"
				? "Fulfilled"
				: formatShopifyStatus(fulfillment.status));
		const estimatedDeliveryAt =
			fulfillment.estimatedDeliveryAt?.toISOString() ?? null;
		const deliveredAt = fulfillment.deliveredAt?.toISOString() ?? null;
		const packages = fulfillment.tracking.filter(
			(info) => Boolean(info.number?.trim()) || Boolean(info.url?.trim()),
		);

		if (packages.length === 0) {
			return [
				{
					status,
					trackingNumber: null,
					carrier: null,
					trackingUrl: null,
					estimatedDeliveryAt,
					deliveredAt,
				},
			];
		}

		return packages.map((info) => ({
			status,
			trackingNumber: info.number?.trim() || null,
			carrier: info.company?.trim() || null,
			trackingUrl: info.url?.trim() || null,
			estimatedDeliveryAt,
			deliveredAt,
		}));
	});

	const seen = new Set<string>();
	return shipments.filter((shipment) => {
		const key =
			shipment.trackingNumber ??
			[shipment.status, shipment.carrier, shipment.estimatedDeliveryAt].join(
				"|",
			);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

const ACTIVITY_MONTHS = 6;

type ResolutionActionRow = {
	ticketId: string;
	type: ActionType;
	createdAt: Date;
	executedAt: Date | null;
	payload: unknown;
	orderId: string | null;
};

function moneyAmount(value: string | number | null | undefined): number {
	const amount = Number(value ?? 0);
	return Number.isFinite(amount) ? amount : 0;
}

function lineItemValue(item: ShopifyLineItem): number {
	if (item.discountedTotal != null && item.discountedTotal !== "") {
		const discounted = Number(item.discountedTotal);
		if (Number.isFinite(discounted)) return roundToCents(discounted);
	}
	return roundToCents(moneyAmount(item.price) * (item.quantity ?? 1));
}

function formatStreetLine(address: {
	address1: string | null;
	address2?: string | null;
}): string {
	return [address.address1, address.address2].filter(Boolean).join(", ");
}

function formatCityLine(address: {
	city: string | null;
	provinceCode: string | null;
	zip?: string | null;
}): string {
	const cityState = [address.city, address.provinceCode].filter(Boolean).join(", ");
	return [cityState, address.zip].filter(Boolean).join(" ");
}

function toShippingAddress(
	address: ShopifyMailingAddress | ShopifyShippingAddress | null | undefined,
): CustomerProfile["shippingAddress"] {
	if (!address) return null;
	const street = formatStreetLine(address);
	const cityLine = formatCityLine(address);
	if (!street && !cityLine) return null;
	return { street: street || "—", cityLine };
}

function buildMonthlyActivity(
	orders: ShopifyOrder[],
	now = new Date(),
): CustomerProfile["monthlyActivity"] {
	const buckets: CustomerProfile["monthlyActivity"] = [];
	for (let i = ACTIVITY_MONTHS - 1; i >= 0; i--) {
		const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
		buckets.push({
			key: `${date.getFullYear()}-${date.getMonth()}`,
			label: date.toLocaleDateString("en-US", { month: "short" }).toUpperCase(),
			value: 0,
		});
	}
	const index = new Map(buckets.map((bucket, i) => [bucket.key, i]));
	for (const order of orders) {
		const created = order.shopifyCreatedAt;
		const key = `${created.getFullYear()}-${created.getMonth()}`;
		const i = index.get(key);
		if (i == null) continue;
		buckets[i].value += 1;
	}
	return buckets;
}

function likelyHasSubscription(customer: ShopifyCustomer | null): boolean {
	if (!customer) return false;
	const status = customer.productSubscriberStatus;
	if (status && status !== "never_subscribed") return true;
	return customer.tags.some((tag) => tag.toLowerCase().includes("recharge"));
}

function inferSubscriptionProvider(tags: string[]): string | null {
	for (const tag of tags) {
		const lower = tag.toLowerCase();
		if (lower.includes("recharge")) return "Recharge";
		if (lower.includes("skio")) return "Skio";
		if (lower.includes("loop")) return "Loop";
	}
	return null;
}

function toSubscriptionSummary(
	subscription: RechargeSubscription,
): RechargeSubscriptionSummary {
	return {
		id: subscription.id,
		status: subscription.status,
		productTitle: subscription.productTitle,
		variantTitle: subscription.variantTitle,
		quantity: subscription.quantity,
		price: subscription.price,
		currency: subscription.currency,
		nextChargeAt: subscription.nextChargeAt,
		orderIntervalFrequency: subscription.orderIntervalFrequency,
		orderIntervalUnit: subscription.orderIntervalUnit,
		cancelledAt: subscription.cancelledAt,
	};
}

function buildSubscription(
	rechargeSubscriptions: RechargeSubscription[],
	status: string | null,
	tags: string[],
): CustomerSubscription | null {
	const preferred =
		rechargeSubscriptions.find((item) => item.status === "active") ??
		rechargeSubscriptions[0] ??
		null;
	if (preferred) {
		return {
			provider: "Recharge",
			status: preferred.status,
			planName: subscriptionPlanName(preferred),
			nextChargeAt: preferred.nextChargeAt,
			amount: preferred.price,
		};
	}
	if (!status || status === "never_subscribed") return null;
	return {
		provider: inferSubscriptionProvider(tags),
		status,
		planName: null,
		nextChargeAt: null,
		amount: null,
	};
}

function splitCustomerName(
	customerName: string | null,
	shopifyCustomer: ShopifyCustomer | null,
): {
	name: string | null;
	firstName: string | null;
	lastName: string | null;
	initials: string;
} {
	const nameParts = customerName?.trim().split(/\s+/) ?? [];
	const firstName = shopifyCustomer?.firstName || nameParts[0] || null;
	const lastName =
		shopifyCustomer?.lastName || nameParts.slice(1).join(" ") || null;
	const name =
		[firstName, lastName].filter(Boolean).join(" ") ||
		shopifyCustomer?.displayName ||
		customerName ||
		null;
	const initialsSource = [firstName, lastName].filter(Boolean).join(" ") || name || "";
	return {
		name,
		firstName,
		lastName,
		initials: initialsSource ? formatInitials(initialsSource) : "?",
	};
}

function replacementCostForAction(
	row: ResolutionActionRow,
	ordersById: Map<string, ShopifyOrder>,
): number {
	if (!row.orderId) return 0;
	const order = ordersById.get(row.orderId);
	if (!order) return 0;
	const indexes = parseItemIndexes(
		row.payload,
		"replacementItemIndexes",
		order.lineItems.length,
	);
	if (indexes == null) return moneyAmount(order.total);
	return roundToCents(
		indexes.reduce((sum, index) => {
			const item = order.lineItems[index];
			return item ? sum + lineItemValue(item) : sum;
		}, 0),
	);
}

function buildLastResolution(
	orders: ShopifyOrder[],
	resolutionRows: ResolutionActionRow[],
): CustomerLastResolution | null {
	let latestAt = 0;
	let latestKind: CustomerLastResolution["kind"] | null = null;

	function consider(at: Date, kind: CustomerLastResolution["kind"]) {
		const time = at.getTime();
		if (time > latestAt) {
			latestAt = time;
			latestKind = kind;
		}
	}

	for (const row of resolutionRows) {
		consider(
			row.executedAt ?? row.createdAt,
			row.type === "issue_replacement" ? "replacement" : "refund",
		);
	}
	for (const order of orders) {
		if (order.refunds.length === 0) {
			if (moneyAmount(order.refundedAmount) > 0) {
				consider(order.shopifyCreatedAt, "refund");
			}
			continue;
		}
		for (const refund of order.refunds) {
			consider(refund.createdAt, "refund");
		}
	}

	if (!latestKind) return null;
	return { at: new Date(latestAt).toISOString(), kind: latestKind };
}

async function getCustomerProfile(
	customerEmail: string,
	customerName: string | null,
	currentOrderId?: string | null,
): Promise<CustomerProfile> {
	const email = customerEmail.toLowerCase();

	const [orders, shopifyCustomer, ticketCountRows, resolutionRows] = await Promise.all([
		findOrdersByEmail(email, { first: 50, detail: "history" }).catch((err) => {
			console.error("[getCustomerProfile] Shopify order lookup failed:", err);
			return [] as ShopifyOrder[];
		}),
		findCustomerByEmail(email).catch((err) => {
			console.error("[getCustomerProfile] Shopify customer lookup failed:", err);
			return null;
		}),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(tickets)
			.where(sql`lower(${tickets.customerEmail}) = ${email}`),
		db
			.select({
				ticketId: actions.ticketId,
				type: actions.type,
				createdAt: actions.createdAt,
				executedAt: actions.executedAt,
				payload: actions.payload,
				orderId: tickets.orderId,
			})
			.from(actions)
			.innerJoin(tickets, eq(actions.ticketId, tickets.id))
			.where(
				and(
					sql`lower(${tickets.customerEmail}) = ${email}`,
					inArray(actions.type, ["issue_replacement", "issue_refund"]),
					inArray(actions.status, ["approved", "executing", "executed"]),
				),
			),
	]);

	const rechargeSubscriptions = likelyHasSubscription(shopifyCustomer)
		? await listSubscriptionsByEmail(email).catch((err) => {
				console.error("[getCustomerProfile] Recharge lookup failed:", err);
				return [] as RechargeSubscription[];
			})
		: [];

	return buildCustomerProfile({
		customerEmail: email,
		customerName,
		orders,
		shopifyCustomer,
		ticketCount: ticketCountRows[0]?.count ?? 0,
		resolutionRows,
		currentOrderId,
		rechargeSubscriptions,
		rechargeConfigured: await isRechargeConfigured(),
	});
}

function buildCustomerProfile({
	customerEmail,
	customerName,
	orders,
	shopifyCustomer,
	ticketCount,
	resolutionRows,
	currentOrderId,
	rechargeSubscriptions,
	rechargeConfigured,
}: {
	customerEmail: string;
	customerName: string | null;
	orders: ShopifyOrder[];
	shopifyCustomer: ShopifyCustomer | null;
	ticketCount: number;
	resolutionRows: ResolutionActionRow[];
	currentOrderId?: string | null;
	rechargeSubscriptions: RechargeSubscription[];
	rechargeConfigured: boolean;
}): CustomerProfile {
	let firstOrderAt: Date | null = null;
	let lastOrderFromHistory: Date | null = null;
	let latestPhoneFromOrders: string | null = null;
	let latestPhoneAt = Number.NEGATIVE_INFINITY;
	let latestOrderAddress: ShopifyOrder["shippingAddress"] = null;
	let latestAddressAt = Number.NEGATIVE_INFINITY;
	let refundsSent = 0;
	let spendFromOrders = 0;
	let cancelledOrderCount = 0;
	let refundedOrderCount = 0;
	let highRiskOrderCount = 0;
	let refundsIssued = 0;
	const itemCounts = new Map<string, number>();
	const tagSet = new Set<string>(shopifyCustomer?.tags ?? []);
	const recentOrders: CustomerProfile["recentOrders"] = new Array(orders.length);

	for (let i = 0; i < orders.length; i++) {
		const order = orders[i];
		const createdAt = order.shopifyCreatedAt;
		const createdMs = createdAt.getTime();
		if (!firstOrderAt || createdAt < firstOrderAt) firstOrderAt = createdAt;
		if (!lastOrderFromHistory || createdAt > lastOrderFromHistory) {
			lastOrderFromHistory = createdAt;
		}
		if (order.phone && createdMs >= latestPhoneAt) {
			latestPhoneFromOrders = order.phone;
			latestPhoneAt = createdMs;
		}
		if (order.shippingAddress && createdMs >= latestAddressAt) {
			latestOrderAddress = order.shippingAddress;
			latestAddressAt = createdMs;
		}
		for (const tag of order.tags) tagSet.add(tag);
		for (const item of order.lineItems) {
			const name = item.name?.trim();
			if (!name) continue;
			itemCounts.set(name, (itemCounts.get(name) ?? 0) + (item.quantity ?? 1));
		}
		const refunded = moneyAmount(order.refundedAmount);
		refundsSent += refunded;
		if (order.cancelledAt) {
			cancelledOrderCount += 1;
		} else {
			const total = Number(order.total ?? 0);
			if (Number.isFinite(total)) spendFromOrders += total;
		}
		if (refunded > 0) refundedOrderCount += 1;
		if (
			order.riskRecommendation === "cancel" ||
			order.riskRecommendation === "investigate"
		) {
			highRiskOrderCount += 1;
		}
		if (order.refunds.length > 0) refundsIssued += order.refunds.length;
		else if (refunded > 0) refundsIssued += 1;
		recentOrders[i] = {
			id: order.shopifyOrderId,
			name: order.orderName,
			createdAt: createdAt.toISOString(),
			total: moneyAmount(order.total),
			fulfillmentStatus: order.fulfillmentStatus,
			cancelled: Boolean(order.cancelledAt),
			isCurrent: false,
			adminUrl: shopifyAdminOrderUrl(order.shopifyOrderId),
		};
	}

	if (recentOrders.length > 1) {
		recentOrders.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
	}
	if (recentOrders.length > 50) recentOrders.length = 50;

	const linkedOrderId = currentOrderId?.trim() || null;
	let linkedIndex = -1;
	let fallbackIndex = -1;
	for (let i = 0; i < recentOrders.length; i++) {
		const order = recentOrders[i];
		if (linkedIndex < 0 && linkedOrderId && order.id === linkedOrderId) {
			linkedIndex = i;
		}
		if (fallbackIndex < 0 && !order.cancelled) fallbackIndex = i;
	}
	if (recentOrders.length > 0) {
		const currentIndex =
			linkedIndex >= 0 ? linkedIndex : fallbackIndex >= 0 ? fallbackIndex : 0;
		recentOrders[currentIndex].isCurrent = true;
	}

	let mostPopularItem: string | null = null;
	let mostPopularCount = -1;
	for (const [name, count] of itemCounts) {
		if (
			count > mostPopularCount ||
			(count === mostPopularCount &&
				mostPopularItem != null &&
				name.localeCompare(mostPopularItem) < 0)
		) {
			mostPopularItem = name;
			mostPopularCount = count;
		}
	}

	const lastOrderAt = shopifyCustomer?.lastOrderAt ?? lastOrderFromHistory;
	const officialSpend = shopifyCustomer?.amountSpent;
	const lifetimeSpend =
		officialSpend != null && officialSpend > 0
			? officialSpend
			: spendFromOrders > 0
				? spendFromOrders
				: officialSpend ?? 0;
	const orderCount = shopifyCustomer?.numberOfOrders ?? orders.length;
	const averageOrderValue =
		orderCount > 0 && lifetimeSpend > 0
			? roundToCents(lifetimeSpend / orderCount)
			: null;
	const refundRate =
		lifetimeSpend > 0
			? Math.min(1, refundsSent / lifetimeSpend)
			: refundsSent > 0
				? 1
				: null;

	const seenReplacementTickets = new Set<string>();
	let replacementsSent = 0;
	let replacementValue = 0;
	let ordersById: Map<string, ShopifyOrder> | null = null;
	for (const row of resolutionRows) {
		if (row.type !== "issue_replacement") continue;
		if (seenReplacementTickets.has(row.ticketId)) continue;
		seenReplacementTickets.add(row.ticketId);
		replacementsSent += 1;
		if (!ordersById) {
			ordersById = new Map();
			for (const order of orders) {
				ordersById.set(order.shopifyOrderId, order);
			}
		}
		replacementValue += replacementCostForAction(row, ordersById);
	}
	// FLAG: goodwill spent is not a stored field anywhere in the app.
	// Combined here as Shopify refund totals (order.totalRefundedSet /
	// order.refunds[].totalRefundedSet) plus an estimate of replacement
	// value from executed issue_replacement actions (replaced line items
	// on the original order). Dedicated replacement-order costs are not
	// tracked — confirm this formula before treating the figure as complete.
	const goodwillSpent = roundToCents(refundsSent + replacementValue);

	const shippingAddress =
		toShippingAddress(shopifyCustomer?.defaultAddress) ??
		toShippingAddress(latestOrderAddress);
	const sinceDate = shopifyCustomer?.createdAt ?? firstOrderAt ?? null;
	const identity = splitCustomerName(customerName, shopifyCustomer);
	const tags = [...tagSet];
	const latestPhone = shopifyCustomer?.phone ?? latestPhoneFromOrders;

	return {
		name: identity.name,
		shopifyAdminUrl: shopifyCustomer?.id
			? shopifyAdminCustomerUrl(shopifyCustomer.id)
			: null,
		firstName: identity.firstName,
		lastName: identity.lastName,
		initials: identity.initials,
		email: customerEmail,
		phone: latestPhone,
		customerSince: sinceDate ? formatLongDate(sinceDate.toISOString()) : null,
		orderCount,
		mostPopularItem,
		tags,
		ticketCount,
		replacementsSent,
		refundsSent,
		refundsIssued,
		goodwillSpent,
		lastResolution: buildLastResolution(orders, resolutionRows),
		lifetimeSpend,
		averageOrderValue,
		lastOrdered: lastOrderAt ? formatCustomerSince(lastOrderAt.toISOString()) : null,
		cancelledOrderCount,
		refundedOrderCount,
		refundRate,
		highRiskOrderCount,
		subscriberStatus: shopifyCustomer?.productSubscriberStatus ?? null,
		rfmGroup: shopifyCustomer?.rfmGroup ?? null,
		predictedSpend: shopifyCustomer?.predictedSpendTier ?? null,
		// FLAG: merchant note is Shopify Customer.note. Confirm this is the
		// intended source (vs a metafield) before treating it as complete.
		shopifyNote: shopifyCustomer?.note ?? null,
		shippingAddress,
		monthlyActivity: buildMonthlyActivity(orders),
		recentOrders,
		subscription: buildSubscription(
			rechargeSubscriptions,
			shopifyCustomer?.productSubscriberStatus ?? null,
			tags,
		),
		subscriptions: rechargeSubscriptions.map(toSubscriptionSummary),
		rechargeConfigured,
		standing: buildCustomerStanding({
			orderCount,
			lifetimeSpend,
			lastOrderAt,
			refundRate,
			highRiskOrderCount,
			ticketCount,
			rfmGroup: shopifyCustomer?.rfmGroup ?? null,
			subscriberStatus: shopifyCustomer?.productSubscriberStatus ?? null,
		}),
	};
}

function buildCustomerStanding({
	orderCount,
	lifetimeSpend,
	lastOrderAt,
	refundRate,
	highRiskOrderCount,
	ticketCount,
	rfmGroup,
	subscriberStatus,
}: {
	orderCount: number;
	lifetimeSpend: number;
	lastOrderAt: Date | null;
	refundRate: number | null;
	highRiskOrderCount: number;
	ticketCount: number;
	rfmGroup: string | null;
	subscriberStatus: string | null;
}): CustomerProfile["standing"] {
	const summary = [
		orderCount === 1 ? "1 order" : `${orderCount} orders`,
		lifetimeSpend > 0 ? `${formatCurrency(lifetimeSpend)} lifetime` : null,
		lastOrderAt ? `last order ${formatRelativeDaysAgo(lastOrderAt.toISOString())}` : null,
	]
		.filter(Boolean)
		.join(" · ");

	if (orderCount === 0) {
		return {
			label: "No Shopify history",
			summary: "No orders on file",
			tone: "neutral",
		};
	}

	if (highRiskOrderCount > 0) {
		return {
			label:
				highRiskOrderCount === 1
					? "Risk flagged on an order"
					: `Risk flagged on ${highRiskOrderCount} orders`,
			summary,
			tone: "alert",
		};
	}

	if (refundRate != null && refundRate >= 0.4) {
		return {
			label: orderCount <= 1 ? "First order refunded" : "Heavy refund history",
			summary,
			tone: "caution",
		};
	}

	if (ticketCount >= 3 && ticketCount >= orderCount) {
		return { label: "Frequent support", summary, tone: "caution" };
	}

	const fromRfm = standingFromRfm(rfmGroup, summary);
	if (fromRfm) return fromRfm;

	if (subscriberStatus === "active") {
		return { label: "Active subscriber", summary, tone: "good" };
	}

	if (orderCount >= 5 && (refundRate == null || refundRate < 0.2)) {
		return { label: "Loyal customer", summary, tone: "good" };
	}

	if (orderCount >= 2) {
		return { label: "Returning customer", summary, tone: "neutral" };
	}

	return { label: "New customer", summary, tone: "neutral" };
}

function standingFromRfm(
	rfmGroup: string | null,
	summary: string,
): CustomerProfile["standing"] | null {
	if (!rfmGroup) return null;

	const toneByGroup: Record<string, CustomerStandingTone> = {
		CHAMPIONS: "good",
		LOYAL: "good",
		ACTIVE: "good",
		AT_RISK: "caution",
		ALMOST_LOST: "caution",
		PREVIOUSLY_LOYAL: "caution",
		DORMANT: "caution",
		NEW: "neutral",
		PROMISING: "neutral",
		PROSPECTS: "neutral",
		NEEDS_ATTENTION: "neutral",
	};

	const labelByGroup: Record<string, string> = {
		CHAMPIONS: "Champion",
		LOYAL: "Loyal customer",
		ACTIVE: "Active customer",
		AT_RISK: "At risk",
		ALMOST_LOST: "Almost lost",
		PREVIOUSLY_LOYAL: "Previously loyal",
		DORMANT: "Dormant",
		NEW: "New customer",
		PROMISING: "Promising",
		PROSPECTS: "Prospect",
		NEEDS_ATTENTION: "Needs attention",
	};

	const tone = toneByGroup[rfmGroup];
	const label = labelByGroup[rfmGroup];
	if (!tone || !label) return null;
	return { label, summary, tone };
}

const EMAIL_COLUMNS = {
	id: true,
	gmailMessageId: true,
	fromEmail: true,
	bodyText: true,
	receivedAt: true,
} as const;

/** Present when the row has HTML, without selecting the HTML itself. */
const HAS_HTML = {
	hasHtml: sql<boolean>`(${emails.bodyHtml} is not null and ${emails.bodyHtml} <> '')`.as(
		"has_html",
	),
};

const ATTACHMENT_COLUMNS = {
	id: true,
	emailId: true,
	s3Bucket: true,
	s3Key: true,
	contentType: true,
	originalFilename: true,
	createdAt: true,
} as const;

const REPLY_COLUMNS = {
	id: true,
	status: true,
	gmailMessageId: true,
	fromEmail: true,
	bodyText: true,
	sentAt: true,
	createdAt: true,
} as const;

const REPLY_HAS_HTML = {
	hasHtml: sql<boolean>`(${replies.bodyHtml} is not null and ${replies.bodyHtml} <> '')`.as(
		"has_html",
	),
};

function emptyCustomerProfile(
	customerEmail: string,
	customerName: string | null,
): CustomerProfile {
	const identity = splitCustomerName(customerName, null);
	return {
		name: identity.name,
		shopifyAdminUrl: null,
		firstName: identity.firstName,
		lastName: identity.lastName,
		initials: identity.initials,
		email: customerEmail,
		phone: null,
		customerSince: null,
		orderCount: 0,
		mostPopularItem: null,
		tags: [],
		ticketCount: 0,
		replacementsSent: 0,
		refundsSent: 0,
		refundsIssued: 0,
		goodwillSpent: 0,
		lastResolution: null,
		lifetimeSpend: 0,
		averageOrderValue: null,
		lastOrdered: null,
		cancelledOrderCount: 0,
		refundedOrderCount: 0,
		refundRate: null,
		highRiskOrderCount: 0,
		subscriberStatus: null,
		rfmGroup: null,
		predictedSpend: null,
		shopifyNote: null,
		shippingAddress: null,
		monthlyActivity: [],
		recentOrders: [],
		subscription: null,
		subscriptions: [],
		rechargeConfigured: false,
		standing: { label: "Loading", summary: "", tone: "neutral" },
	};
}

async function queryTicketRecord(ticketId: string) {
	return db.query.tickets.findFirst({
		columns: {
			id: true,
			gmailThreadId: true,
			customerEmail: true,
			customerName: true,
			shopifyCustomerEmail: true,
			message: true,
			category: true,
			status: true,
			openedAt: true,
			orderId: true,
			assignedTo: true,
			remarks: true,
		},
		where: (tickets, { eq }) => eq(tickets.id, ticketId),
		with: {
			assignee: {
				columns: { id: true, name: true, email: true },
			},
			actions: {
				columns: {
					id: true,
					type: true,
					status: true,
					payload: true,
					createdAt: true,
					executedAt: true,
					executionResult: true,
					failureReason: true,
				},
				orderBy: (actions, { desc }) => [desc(actions.createdAt)],
			},
			emails: {
				columns: EMAIL_COLUMNS,
				extras: HAS_HTML,
				orderBy: (emails, { asc }) => [asc(emails.receivedAt)],
				with: { attachments: { columns: ATTACHMENT_COLUMNS } },
			},
			replies: {
				columns: REPLY_COLUMNS,
				extras: REPLY_HAS_HTML,
				orderBy: (repliesTable, { desc }) => [desc(repliesTable.createdAt)],
			},
			attachments: {
				columns: ATTACHMENT_COLUMNS,
			},
		},
	});
}

type TicketRecord = NonNullable<Awaited<ReturnType<typeof queryTicketRecord>>>;

async function assembleThreadFromDb(ticketId: string, gmailThreadId: string) {
	const loadByThread =
		Boolean(gmailThreadId) && !isSyntheticGmailThreadId(gmailThreadId);
	// Ticket row and thread messages don't depend on each other.
	const [ticket, threadEmails, threadReplies] = await Promise.all([
		queryTicketRecord(ticketId),
		loadByThread
			? db.query.emails.findMany({
					columns: EMAIL_COLUMNS,
					extras: HAS_HTML,
					where: (emails, { eq }) => eq(emails.gmailThreadId, gmailThreadId),
					orderBy: (emails, { asc }) => [asc(emails.receivedAt)],
					with: { attachments: { columns: ATTACHMENT_COLUMNS } },
				})
			: Promise.resolve([]),
		// Replies may be stored with only gmailThreadId (ticketId null) before
		// promotion — still include them in the conversation.
		loadByThread
			? db.query.replies.findMany({
					columns: REPLY_COLUMNS,
					extras: REPLY_HAS_HTML,
					where: (repliesTable, { and: andWhere, eq: eqCol }) =>
						andWhere(
							eqCol(repliesTable.gmailThreadId, gmailThreadId),
							eqCol(repliesTable.status, "sent"),
						),
					orderBy: (repliesTable, { asc: ascCol }) => [
						ascCol(repliesTable.createdAt),
					],
				})
			: Promise.resolve([]),
	]);
	if (!ticket) return null;

	let inboundEmails = ticket.emails;
	if (threadEmails.length > 0) {
		const byId = new Map(inboundEmails.map((email) => [email.id, email]));
		for (const email of threadEmails) {
			byId.set(email.id, email);
		}
		inboundEmails = [...byId.values()].sort(
			(a, b) => a.receivedAt.getTime() - b.receivedAt.getTime(),
		);
	}

	const repliesById = new Map(ticket.replies.map((reply) => [reply.id, reply]));
	for (const reply of threadReplies) {
		repliesById.set(reply.id, reply);
	}
	const ticketReplies = [...repliesById.values()];

	let messageBody = stripQuotedReplyLines(inboundEmails[0]?.bodyText ?? "");
	if (!messageBody) {
		messageBody = ticket.message ?? "";
	}

	const messages = toThreadMessages(
		inboundEmails,
		ticketReplies,
		ticket.attachments.filter((file) => !file.emailId),
		messageBody,
		ticket.openedAt,
	);

	return { ticket, messageBody, messages };
}

/**
 * Pull every Gmail message into the DB before serving the thread. Sync sits
 * outside the TTL cache so a warm hover cannot freeze an incomplete conversation.
 */
const loadTicketThreadData = cache(async (ticketId: string) => {
	const [meta] = await db
		.select({
			gmailThreadId: tickets.gmailThreadId,
			status: tickets.status,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	if (!meta) return null;

	if (
		meta.gmailThreadId &&
		!isSyntheticGmailThreadId(meta.gmailThreadId) &&
		meta.status !== "spam" &&
		meta.status !== "trash"
	) {
		const sync = await syncGmailThread(meta.gmailThreadId, { force: true });
		if (sync.ingested > 0) {
			invalidateTicketReadCache(ticketId);
		}
	}

	return readTicketThreadCached(ticketId, () =>
		assembleThreadFromDb(ticketId, meta.gmailThreadId),
	);
});

async function assembleTicketDetail(
	ticket: TicketRecord,
	messageBody: string,
	messages: TicketThreadMessage[],
	shopify: {
		order: ShopifyOrder | null;
		customerProfile: CustomerProfile;
		escalateTo: TicketAssignee | null;
		escalateToUserId: string | null;
	},
): Promise<TicketDetail> {
	const pendingAction = pickPendingAction(ticket.actions);
	const order = toOrderSummary(shopify.order);
	const orderMatched = Boolean(order);
	const refundAmount =
		pendingAction?.type === "issue_refund"
			? parseRefundAmount(pendingAction.payload, order?.total ?? null)
			: null;
	const itemCount = shopify.order
		? shopify.order.lineItems.filter((item) =>
				Boolean(item.name?.trim() || item.title?.trim()),
			).length
		: 0;
	const refundItemIndexes =
		pendingAction?.type === "issue_refund"
			? parseItemIndexes(
					pendingAction.payload,
					"refundItemIndexes",
					itemCount,
				)
			: null;
	const replacementItemIndexes =
		pendingAction?.type === "issue_replacement"
			? parseItemIndexes(
					pendingAction.payload,
					"replacementItemIndexes",
					itemCount,
				)
			: null;
	const refundItemQuantities =
		pendingAction?.type === "issue_refund"
			? parseItemQuantitySelections(
					pendingAction.payload,
					"refundItemQuantities",
					itemCount,
				)
			: null;
	const replacementItemQuantities =
		pendingAction?.type === "issue_replacement"
			? parseItemQuantitySelections(
					pendingAction.payload,
					"replacementItemQuantities",
					itemCount,
				)
			: null;
	const includeShipping =
		pendingAction?.type === "issue_refund"
			? parseIncludeShipping(pendingAction.payload)
			: null;
	const includeDiscount =
		pendingAction?.type === "issue_refund"
			? parseIncludeDiscount(pendingAction.payload)
			: null;
	const subscriptionSelection = isSubscriptionAction(pendingAction?.type)
		? parseSubscriptionSelection(pendingAction.payload)
		: { subscriptionId: null, operation: null, pauseMonths: null };
	const matchedOrder = shopify.order ? toOrder(shopify.order) : null;

	return {
		id: ticket.id,
		ticketNumber: `NOOLY-CX-${ticket.id.slice(0, 5)}`,
		customerName: ticket.customerName,
		customerEmail: ticket.customerEmail,
		isFirstTimeCustomer: shopify.customerProfile.orderCount <= 1,
		receivedAt: ticket.openedAt.toISOString(),
		subjectTag: ticket.category
			? (TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category)
			: "General inquiry",
		customerMessagePreview: messageBody.slice(0, 60),
		customerMessageBody: messageBody,
		messages,
		customerProfile: shopify.customerProfile,
		order,
		shopifyOrderId: ticket.orderId ?? null,
		shopifyCustomerEmail: ticket.shopifyCustomerEmail ?? null,
		shopifyOrder: matchedOrder,
		shopifyAdminUrl: ticket.orderId ? shopifyAdminOrderUrl(ticket.orderId) : null,
		category: ticket.category,
		approvalOutcome: toApprovalOutcome(
			asActionType(pendingAction?.type),
			orderMatched,
			refundAmount,
			order?.total ?? null,
			shopify.escalateTo,
		),
		replyDraft:
			ticket.replies.find((reply) => reply.status === "draft")?.bodyText ?? null,
		selectedActionType: asActionType(pendingAction?.type),
		actionId: pendingAction?.id ?? null,
		refundAmount,
		refundItemIndexes,
		refundItemQuantities,
		replacementItemIndexes,
		replacementItemQuantities,
		includeShipping,
		includeDiscount,
		escalateToUserId: shopify.escalateTo?.id ?? shopify.escalateToUserId,
		subscriptionId: subscriptionSelection.subscriptionId,
		subscriptionOperation: subscriptionSelection.operation,
		pauseMonths: subscriptionSelection.pauseMonths,
		remarks: parseTicketRemarks(ticket.remarks),
		assignedTo: ticket.assignee
			? {
					id: ticket.assignee.id,
					name: ticket.assignee.name,
					email: ticket.assignee.email,
				}
			: null,
		ticketStatus: isTicketView(ticket.status) ? ticket.status : "open",
		gmailUrl: gmailThreadUrl(ticket.gmailThreadId),
		orderResolutions: toOrderResolutions(ticket.actions as Action[]),
		slaLabel: null, // TODO: compute from your SLA target once you track one
	};
}

const EMPTY_THREAD_RICH: ThreadRich = { htmlById: {}, urlById: {} };

/**
 * HTML and signed attachment URLs for a thread already loaded as text.
 * Started alongside the shell so it can stream in the same response.
 */
export function getThreadRich(ticketId: string): Promise<ThreadRich> {
	return loadThreadRich(ticketId).catch((err) => {
		console.error("[getThreadRich] failed:", err);
		return EMPTY_THREAD_RICH;
	});
}

const loadThreadRich = cache(async (ticketId: string): Promise<ThreadRich> => {
	const thread = await loadTicketThreadData(ticketId);
	if (!thread) return EMPTY_THREAD_RICH;

	const ids = thread.messages
		.map((message) => message.id)
		.filter((id) => id !== "fallback" && !id.includes(":"));
	const attachmentIds = thread.messages.flatMap((message) =>
		(message.attachments ?? []).map((file) => file.id),
	);

	const [emailRows, replyRows, files] = await Promise.all([
		ids.length === 0
			? Promise.resolve([])
			: db
					.select({ id: emails.id, bodyHtml: emails.bodyHtml })
					.from(emails)
					.where(inArray(emails.id, ids)),
		ids.length === 0
			? Promise.resolve([])
			: db
					.select({ id: replies.id, bodyHtml: replies.bodyHtml })
					.from(replies)
					.where(inArray(replies.id, ids)),
		attachmentIds.length === 0
			? Promise.resolve([])
			: db
					.select({
						id: attachments.id,
						s3Bucket: attachments.s3Bucket,
						s3Key: attachments.s3Key,
					})
					.from(attachments)
					.where(inArray(attachments.id, attachmentIds)),
	]);

	const htmlById: Record<string, string | null> = {};
	for (const row of [...emailRows, ...replyRows]) {
		const html = row.bodyHtml ? stripQuotedHtml(row.bodyHtml) : "";
		htmlById[row.id] = html || null;
	}

	const signed = await Promise.all(
		files.map(async (file) => {
			const url = await getObjectUrl(file.s3Bucket, file.s3Key).catch((err) => {
				console.error("[getThreadRich] failed to sign attachment URL:", err);
				return null;
			});
			return [file.id, url] as const;
		}),
	);

	return { htmlById, urlById: Object.fromEntries(signed) };
});

/** Syncs the Gmail thread, then returns the full agent/customer conversation. */
export const getTicketThread = cache(async (
	ticketId: string,
): Promise<TicketDetail | null> => {
	const thread = await loadTicketThreadData(ticketId);
	if (!thread) return null;
	const pendingAction = pickPendingAction(thread.ticket.actions);
	const escalateToUserId =
		pendingAction?.type === "escalate_to_human"
			? parseEscalateToUserId(pendingAction.payload)
			: null;
	return assembleTicketDetail(thread.ticket, thread.messageBody, thread.messages, {
		order: null,
		customerProfile: emptyCustomerProfile(
			thread.ticket.shopifyCustomerEmail || thread.ticket.customerEmail,
			thread.ticket.customerName,
		),
		escalateTo: null,
		escalateToUserId,
	});
});

export const getTicketDetail = cache(async (
	ticketId: string,
): Promise<TicketDetail | null> => {
	const thread = await loadTicketThreadData(ticketId);
	if (!thread) return null;

	const ticket = thread.ticket;
	const pendingAction = pickPendingAction(ticket.actions);
	const escalateToUserId =
		pendingAction?.type === "escalate_to_human"
			? parseEscalateToUserId(pendingAction.payload)
			: null;

	const escalatePromise = escalateToUserId
		? db
				.select({
					id: users.id,
					name: users.name,
					email: users.email,
				})
				.from(users)
				.where(eq(users.id, escalateToUserId))
				.limit(1)
				.then((rows) => rows[0] ?? null)
		: Promise.resolve(null);

	const linkedEmail = ticket.shopifyCustomerEmail?.trim().toLowerCase() ?? "";
	const ticketEmail = ticket.customerEmail.trim().toLowerCase();
	const preliminaryEmail = linkedEmail || ticketEmail;

	// A hover prefetch fills this cache. Reuse it on the click that follows.
	// A cold open still bypasses the cache so the order is live. Shopify
	// mutations drop the entry before the page revalidates.
	// The profile for the linked/ticket email starts at the same time. If the
	// order belongs to a different email, that profile is discarded below and
	// the order customer's profile is loaded — same person as before.
	const shopifyOrderPromise = ticket.orderId
		? getOrderById(ticket.orderId, {
				bust: !hasFreshOrder(ticket.orderId),
			}).catch((err) => {
				console.error("[getTicketDetail] Shopify order lookup failed:", err);
				return null;
			})
		: Promise.resolve(null);

	const [shopifyOrder, preliminaryProfile, escalateTo] = await Promise.all([
		shopifyOrderPromise,
		getCustomerProfile(
			preliminaryEmail,
			preliminaryEmail === ticketEmail ? ticket.customerName : null,
			ticket.orderId,
		),
		escalatePromise,
	]);

	const orderEmail = shopifyOrder?.email?.trim().toLowerCase() ?? "";
	const profileEmail = orderEmail || linkedEmail || ticketEmail;
	const customerProfile =
		profileEmail === preliminaryEmail
			? preliminaryProfile
			: await getCustomerProfile(
					profileEmail,
					profileEmail === ticketEmail ? ticket.customerName : null,
					ticket.orderId,
				);

	return assembleTicketDetail(ticket, thread.messageBody, thread.messages, {
		order: shopifyOrder,
		customerProfile,
		escalateTo,
		escalateToUserId,
	});
});

function toThreadMessages(
	inboundEmails: {
		id: string;
		gmailMessageId?: string | null;
		fromEmail?: string | null;
		bodyText: string | null;
		hasHtml?: boolean | null;
		receivedAt: Date;
		attachments?: {
			id: string;
			s3Bucket: string;
			s3Key: string;
			contentType: string;
			originalFilename: string | null;
		}[];
	}[],
	ticketReplies: {
		id: string;
		status: string;
		gmailMessageId?: string | null;
		fromEmail?: string | null;
		bodyText: string | null;
		hasHtml?: boolean | null;
		sentAt: Date | null;
		createdAt: Date;
	}[],
	outboundAttachments: {
		id: string;
		emailId: string | null;
		s3Bucket: string;
		s3Key: string;
		contentType: string;
		originalFilename: string | null;
		createdAt: Date;
	}[],
	fallbackBody: string,
	openedAt: Date,
): TicketThreadMessage[] {
	const messages: TicketThreadMessage[] = [];

	function toAttachment(file: {
		id: string;
		s3Key: string;
		contentType: string;
		originalFilename: string | null;
	}): TicketThreadAttachment {
		return {
			id: file.id,
			filename: file.originalFilename || file.s3Key.split("/").pop() || "attachment",
			contentType: file.contentType,
			// Signed in getThreadRich so the text shell does not wait on it.
			url: null,
		};
	}

	const replyGmailIds = new Set(
		ticketReplies
			.map((reply) => reply.gmailMessageId)
			.filter((id): id is string => Boolean(id)),
	);

	for (const email of inboundEmails) {
		if (email.gmailMessageId && replyGmailIds.has(email.gmailMessageId)) {
			continue;
		}
		const body =
			getLatestMessage(email.bodyText) ||
			stripQuotedReplyLines(email.bodyText ?? "");
		const fileAttachments = (email.attachments ?? []).map(toAttachment);
		if (!body && !email.hasHtml && fileAttachments.length === 0) continue;
		messages.push({
			id: email.id,
			role: isSupportFromEmail(email.fromEmail) ? "support" : "customer",
			body,
			sentAt: email.receivedAt.toISOString(),
			attachments: fileAttachments,
		});
	}

	const usedOutbound = new Set<string>();
	const sentReplies = ticketReplies
		.filter((reply) => reply.status === "sent")
		.slice()
		.sort(
			(a, b) =>
				(a.sentAt ?? a.createdAt).getTime() - (b.sentAt ?? b.createdAt).getTime(),
		);

	for (const reply of sentReplies) {
		const sentAt = reply.sentAt ?? reply.createdAt;
		const replyFiles = outboundAttachments.filter((file) => {
			if (usedOutbound.has(file.id)) return false;
			const created = file.createdAt.getTime();
			return (
				created >= reply.createdAt.getTime() - 2000 &&
				created <= sentAt.getTime() + 120_000
			);
		});
		for (const file of replyFiles) usedOutbound.add(file.id);

		const fileAttachments = replyFiles.map(toAttachment);

		const body =
			getLatestMessage(reply.bodyText) ||
			stripQuotedReplyLines(reply.bodyText ?? "");
		if (!body && !reply.hasHtml && fileAttachments.length === 0) continue;
		messages.push({
			id: reply.id,
			role: "support",
			body,
			sentAt: sentAt.toISOString(),
			attachments: fileAttachments,
		});
	}

	const quoteSources: {
		id: string;
		fromEmail: string | null;
		bodyText: string | null;
		sentAt: Date;
	}[] = [];

	for (const email of inboundEmails) {
		if (email.gmailMessageId && replyGmailIds.has(email.gmailMessageId)) continue;
		quoteSources.push({
			id: email.id,
			fromEmail: email.fromEmail ?? null,
			bodyText: email.bodyText,
			sentAt: email.receivedAt,
		});
	}
	for (const reply of sentReplies) {
		quoteSources.push({
			id: reply.id,
			fromEmail: reply.fromEmail ?? null,
			bodyText: reply.bodyText,
			sentAt: reply.sentAt ?? reply.createdAt,
		});
	}
	quoteSources.sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime());

	for (const source of quoteSources) {
		const previous = getQuotedPreviousMessage(source.bodyText);
		if (!previous || messages.some((message) => textsOverlap(message.body, previous))) {
			continue;
		}
		messages.push({
			id: `${source.id}:previous`,
			role: isSupportFromEmail(source.fromEmail) ? "customer" : "support",
			body: previous,
			sentAt: new Date(source.sentAt.getTime() - 1000).toISOString(),
		});
	}

	messages.sort((a, b) => a.sentAt.localeCompare(b.sentAt));

	if (messages.length === 0 && fallbackBody) {
		messages.push({
			id: "fallback",
			role: "customer",
			body: fallbackBody,
			sentAt: openedAt.toISOString(),
		});
	}

	return messages;
}
