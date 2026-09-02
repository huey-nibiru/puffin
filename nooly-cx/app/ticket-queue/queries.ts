import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { actions, tickets, users, type Action, type Ticket } from "@/db/schema";
import { auth } from "@/lib/auth";
import { findCustomerByEmail, type ShopifyCustomer } from "@/lib/shopify/customers";
import { findOrdersByEmail, getOrderById, type ShopifyOrder } from "@/lib/shopify/orders";
import { getObjectUrl } from "@/lib/s3/client";
import {
	ACTION_APPROVAL_DESCRIPTIONS,
	ACTION_TYPE_LABELS,
	TICKET_CATEGORY_LABELS,
	type ActionType,
} from "./action-types";
import {
	formatAssigneeWithEmail,
	formatCurrency,
	formatCustomerSince,
	formatRelativeDaysAgo,
	formatShopifyStatus,
	getLatestMessage,
} from "./format";
import { parseTicketRemarks } from "./remarks";
import {
	type CustomerProfile,
	type CustomerStandingTone,
	type OrderTrackingShipment,
	type QueueStatus,
	type QueueTicketItem,
	type QueueView,
	type TicketAssignee,
	type TicketDetail,
	type TicketOrderSummary,
	type TicketThreadMessage,
} from "./queue-types";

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

function stripQuotedReplyLines(body: string): string {
	const headerMatch = NOOLY_WROTE_HEADER.exec(body);
	const withoutNoolyQuote = headerMatch
		? body.slice(0, headerMatch.index)
		: body;
	return withoutNoolyQuote
		.split(/\r?\n/)
		.filter((line) => !line.trimStart().startsWith(">"))
		.join("\n")
		.trim();
}

function pickPendingAction(actions: Action[]): Action | null {
	const pending = actions.find((action) => action.status === "pending_approval");
	return pending ?? actions[0] ?? null;
}

function toQueueStatus(ticket: Ticket, pendingAction: Action | null): QueueStatus {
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
						"Nothing else will run automatically.",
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

function toTags(ticket: Ticket, pendingAction: Action | null): string[] {
	const tags: string[] = [];
	if (ticket.category) {
		tags.push(TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category);
	}
	if (pendingAction) tags.push(ACTION_TYPE_TAG_LABELS[pendingAction.type] ?? pendingAction.type);
	return tags;
}

// Short, list-row-friendly phrasing for each action type. Feel free to
// merge this into ACTION_TYPE_LABELS in action-types.ts if you'd rather
// keep one source of truth.
const ACTION_TYPE_TAG_LABELS: Partial<Record<ActionType, string>> = {
	issue_refund: "Issue refund",
	issue_replacement: "Send replacement",
	send_tracking_info: "Send tracking",
	send_info_reply: "Send info reply",
	escalate_to_human: "Send to you",
};

export async function getAssignableUsers(): Promise<TicketAssignee[]> {
	return db
		.select({
			id: users.id,
			name: users.name,
			email: users.email,
		})
		.from(users)
		.where(inArray(users.status, ["active", "invited"]))
		.orderBy(asc(users.email));
}

export async function getAdminUsers(): Promise<TicketAssignee[]> {
	return db
		.select({
			id: users.id,
			name: users.name,
			email: users.email,
		})
		.from(users)
		.where(
			and(eq(users.role, "admin"), inArray(users.status, ["active", "invited"])),
		)
		.orderBy(asc(users.email));
}

export async function getQueueTickets(
	view: QueueView = "open",
): Promise<QueueTicketItem[]> {
	const currentUserId =
		view === "mine" ? (await auth())?.user?.id : undefined;
	if (view === "mine" && !currentUserId) {
		return [];
	}

	const rows = await db.query.tickets.findMany({
		where: (tickets, { and, eq, isNull }) => {
			if (view === "mine") {
				return eq(tickets.assignedTo, currentUserId as string);
			}
			if (view === "open") {
				return and(eq(tickets.status, "open"), isNull(tickets.assignedTo));
			}
			return eq(tickets.status, view);
		},
		orderBy: (tickets, { desc }) => [desc(tickets.openedAt)],
		with: {
			assignee: true,
			actions: {
				orderBy: (actions, { desc }) => [desc(actions.createdAt)],
			},
		},
	});

	const items: QueueTicketItem[] = rows.map((ticket) => {
		const pendingAction = pickPendingAction(ticket.actions);
		const orderMatched = Boolean(ticket.orderId);

		return {
			id: ticket.id,
			ticketNumber: `NOOLY-CX-${ticket.id.slice(0, 5)}`,
			customerName: ticket.customerName,
			customerEmail: ticket.customerEmail,
			receivedAt: ticket.openedAt.toISOString(),
			queueStatus: toQueueStatus(ticket, pendingAction),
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
			selectedActionType: pendingAction?.type ?? null,
		};
	});

	return items;
}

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

async function getCustomerProfile(
	customerEmail: string,
	customerName: string | null,
): Promise<CustomerProfile> {
	const email = customerEmail.toLowerCase();

	const [orders, shopifyCustomer, ticketRows, replacementRows] = await Promise.all([
		findOrdersByEmail(email, { first: 50 }).catch((err) => {
			console.error("[getCustomerProfile] Shopify order lookup failed:", err);
			return [] as ShopifyOrder[];
		}),
		findCustomerByEmail(email).catch((err) => {
			console.error("[getCustomerProfile] Shopify customer lookup failed:", err);
			return null;
		}),
		db
			.select({ id: tickets.id })
			.from(tickets)
			.where(sql`lower(${tickets.customerEmail}) = ${email}`),
		db
			.select({ ticketId: actions.ticketId })
			.from(actions)
			.innerJoin(tickets, eq(actions.ticketId, tickets.id))
			.where(
				and(
					sql`lower(${tickets.customerEmail}) = ${email}`,
					eq(actions.type, "issue_replacement"),
					inArray(actions.status, ["approved", "executing", "executed"]),
				),
			),
	]);

	return buildCustomerProfile({
		customerEmail,
		customerName,
		orders,
		shopifyCustomer,
		ticketCount: ticketRows.length,
		replacementsSent: new Set(replacementRows.map((row) => row.ticketId)).size,
	});
}

function buildCustomerProfile({
	customerEmail,
	customerName,
	orders,
	shopifyCustomer,
	ticketCount,
	replacementsSent,
}: {
	customerEmail: string;
	customerName: string | null;
	orders: ShopifyOrder[];
	shopifyCustomer: ShopifyCustomer | null;
	ticketCount: number;
	replacementsSent: number;
}): CustomerProfile {
	const firstOrderAt = orders.reduce<Date | null>((earliest, order) => {
		if (!order.shopifyCreatedAt) return earliest;
		if (!earliest || order.shopifyCreatedAt < earliest) return order.shopifyCreatedAt;
		return earliest;
	}, null);

	const lastOrderFromHistory = orders.reduce<Date | null>((latest, order) => {
		if (!order.shopifyCreatedAt) return latest;
		if (!latest || order.shopifyCreatedAt > latest) return order.shopifyCreatedAt;
		return latest;
	}, null);
	const lastOrderAt = shopifyCustomer?.lastOrderAt ?? lastOrderFromHistory;

	const latestPhone =
		shopifyCustomer?.phone ??
		[...orders]
			.sort((a, b) => b.shopifyCreatedAt.getTime() - a.shopifyCreatedAt.getTime())
			.find((order) => order.phone)?.phone ??
		null;

	const itemCounts = new Map<string, number>();
	for (const order of orders) {
		for (const item of order.lineItems) {
			const name = item.name?.trim();
			if (!name) continue;
			itemCounts.set(name, (itemCounts.get(name) ?? 0) + (item.quantity ?? 1));
		}
	}
	const mostPopularItem =
		[...itemCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ??
		null;

	const tags = [
		...new Set([...(shopifyCustomer?.tags ?? []), ...orders.flatMap((order) => order.tags)]),
	];

	const refundsSent = orders.reduce((sum, order) => {
		const amount = Number(order.refundedAmount ?? 0);
		return sum + (Number.isFinite(amount) ? amount : 0);
	}, 0);

	const activeOrders = orders.filter((order) => !order.cancelledAt);
	const spendFromOrders = activeOrders.reduce((sum, order) => {
		const amount = Number(order.total ?? 0);
		return sum + (Number.isFinite(amount) ? amount : 0);
	}, 0);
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

	const cancelledOrderCount = orders.filter((order) => order.cancelledAt).length;
	const refundedOrderCount = orders.filter((order) => {
		const amount = Number(order.refundedAmount ?? 0);
		return Number.isFinite(amount) && amount > 0;
	}).length;
	const refundRate =
		lifetimeSpend > 0
			? Math.min(1, refundsSent / lifetimeSpend)
			: refundsSent > 0
				? 1
				: null;
	const highRiskOrderCount = orders.filter((order) => {
		const risk = order.riskRecommendation;
		return risk === "cancel" || risk === "investigate";
	}).length;

	const sinceDate = firstOrderAt ?? shopifyCustomer?.createdAt ?? null;

	return {
		name: customerName || shopifyCustomer?.displayName || null,
		email: customerEmail,
		phone: latestPhone,
		customerSince: sinceDate ? formatCustomerSince(sinceDate.toISOString()) : null,
		orderCount,
		mostPopularItem,
		tags,
		ticketCount,
		replacementsSent,
		refundsSent,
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
		shopifyNote: shopifyCustomer?.note ?? null,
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

export async function getTicketDetail(ticketId: string): Promise<TicketDetail | null> {
	const ticket = await db.query.tickets.findFirst({
		where: (tickets, { eq }) => eq(tickets.id, ticketId),
		with: {
			assignee: true,
			actions: {
				orderBy: (actions, { desc }) => [desc(actions.createdAt)],
			},
			emails: {
				orderBy: (emails, { asc }) => [asc(emails.receivedAt)],
				with: { attachments: true },
			},
			replies: {
				orderBy: (replies, { desc }) => [desc(replies.createdAt)],
			},
			attachments: true,
		},
	});

	if (!ticket) return null;

	const pendingAction = pickPendingAction(ticket.actions);
	const shopifyOrder = ticket.orderId
		? await getOrderById(ticket.orderId).catch((err) => {
				console.error("[getTicketDetail] Shopify order lookup failed:", err);
				return null;
			})
		: null;
	const order = toOrderSummary(shopifyOrder);
	const orderMatched = Boolean(order);
	const refundAmount =
		pendingAction?.type === "issue_refund"
			? parseRefundAmount(pendingAction.payload, order?.total ?? null)
			: null;
	const refundItemIndexes =
		pendingAction?.type === "issue_refund"
			? parseItemIndexes(
					pendingAction.payload,
					"refundItemIndexes",
					order?.contents.length ?? 0,
				)
			: null;
	const replacementItemIndexes =
		pendingAction?.type === "issue_replacement"
			? parseItemIndexes(
					pendingAction.payload,
					"replacementItemIndexes",
					order?.contents.length ?? 0,
				)
			: null;
	const escalateToUserId =
		pendingAction?.type === "escalate_to_human"
			? parseEscalateToUserId(pendingAction.payload)
			: null;
	const escalateTo = escalateToUserId
		? await db
				.select({
					id: users.id,
					name: users.name,
					email: users.email,
				})
				.from(users)
				.where(eq(users.id, escalateToUserId))
				.limit(1)
				.then((rows) => rows[0] ?? null)
		: null;

	// Tickets store gmail_thread_id; body_text lives on the originating
	// emails row (linked via emails.ticket_id, same Gmail thread).
	let messageBody = stripQuotedReplyLines(ticket.emails[0]?.bodyText ?? "");
	if (!messageBody) {
		const threadEmail = await db.query.emails.findFirst({
			where: (emails, { eq }) => eq(emails.gmailThreadId, ticket.gmailThreadId),
			orderBy: (emails, { asc }) => [asc(emails.receivedAt)],
			columns: { bodyText: true },
		});
		messageBody = stripQuotedReplyLines(threadEmail?.bodyText ?? "");
	}
	if (!messageBody) {
		messageBody = ticket.message ?? "";
	}

	let inboundEmails = ticket.emails;
	if (inboundEmails.length === 0) {
		inboundEmails = await db.query.emails.findMany({
			where: (emails, { eq }) => eq(emails.gmailThreadId, ticket.gmailThreadId),
			orderBy: (emails, { asc }) => [asc(emails.receivedAt)],
			with: { attachments: true },
		});
	}

	const customerProfile = await getCustomerProfile(
		ticket.customerEmail,
		ticket.customerName,
	);

	return {
		id: ticket.id,
		ticketNumber: `NOOLY-CX-${ticket.id.slice(0, 5)}`,
		customerName: ticket.customerName,
		customerEmail: ticket.customerEmail,
		isFirstTimeCustomer: customerProfile.orderCount <= 1,
		receivedAt: ticket.openedAt.toISOString(),
		subjectTag: ticket.category
			? (TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category)
			: "General inquiry",
		customerMessagePreview: messageBody.slice(0, 60),
		customerMessageBody: messageBody,
		messages: await toThreadMessages(
			inboundEmails,
			ticket.replies,
			ticket.attachments.filter((file) => !file.emailId),
			messageBody,
			ticket.openedAt,
		),
		customerProfile,
		order,
		shopifyOrderId: ticket.orderId ?? null,
		category: ticket.category,
		approvalOutcome: toApprovalOutcome(
			pendingAction?.type ?? null,
			orderMatched,
			refundAmount,
			order?.total ?? null,
			escalateTo,
		),
		replyDraft:
			ticket.replies.find((reply) => reply.status === "draft")?.bodyText ?? null,
		selectedActionType: pendingAction?.type ?? null,
		actionId: pendingAction?.id ?? null,
		refundAmount,
		refundItemIndexes,
		replacementItemIndexes,
		escalateToUserId: escalateTo?.id ?? escalateToUserId,
		remarks: parseTicketRemarks(ticket.remarks),
		assignedTo: ticket.assignee
			? {
					id: ticket.assignee.id,
					name: ticket.assignee.name,
					email: ticket.assignee.email,
				}
			: null,
		slaLabel: null, // TODO: compute from your SLA target once you track one
	};
}

async function toThreadMessages(
	inboundEmails: {
		id: string;
		bodyText: string | null;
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
		bodyText: string | null;
		bodyHtml: string | null;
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
): Promise<TicketThreadMessage[]> {
	const messages: TicketThreadMessage[] = [];

	for (const email of inboundEmails) {
		const body =
			getLatestMessage(email.bodyText) ||
			stripQuotedReplyLines(email.bodyText ?? "");
		const fileAttachments = await Promise.all(
			(email.attachments ?? []).map(async (file) => ({
				id: file.id,
				filename: file.originalFilename || file.s3Key.split("/").pop() || "attachment",
				contentType: file.contentType,
				url: await getObjectUrl(file.s3Bucket, file.s3Key).catch((err) => {
					console.error("[toThreadMessages] failed to sign attachment URL:", err);
					return null;
				}),
			})),
		);
		if (!body && fileAttachments.length === 0) continue;
		messages.push({
			id: email.id,
			role: "customer",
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

		const fileAttachments = await Promise.all(
			replyFiles.map(async (file) => ({
				id: file.id,
				filename: file.originalFilename || file.s3Key.split("/").pop() || "attachment",
				contentType: file.contentType,
				url: await getObjectUrl(file.s3Bucket, file.s3Key).catch((err) => {
					console.error("[toThreadMessages] failed to sign outbound attachment URL:", err);
					return null;
				}),
			})),
		);

		const body = reply.bodyText?.trim() ?? "";
		if (!body && fileAttachments.length === 0) continue;
		messages.push({
			id: reply.id,
			role: "support",
			body,
			html: reply.bodyHtml,
			sentAt: sentAt.toISOString(),
			attachments: fileAttachments,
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
