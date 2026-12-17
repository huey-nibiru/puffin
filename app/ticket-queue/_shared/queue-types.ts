import type { ItemQuantitySelection } from "@/lib/shopify/line-quantity";
import type { ActionType } from "./action-types";

/**
 * These are presentation-layer view models — deliberately decoupled from
 * `db/schema.ts` so the list/detail components don't care where the data
 * comes from. `queries.ts` is the only file responsible for mapping your
 * real `tickets` / `actions` / `replies` rows into these
 * shapes. Adjust the mapping there, not the component props here.
 */

/** Drives the left rail and wait-time emphasis. */
export type QueueStatus = "needs_you" | "waiting" | "reply_only";

/** Queue views that map 1:1 to tickets.status. */
export const TICKET_VIEWS = ["open", "closed", "snoozed", "spam", "trash"] as const;
export type TicketView = (typeof TICKET_VIEWS)[number];

/**
 * Sidebar queue views on /main — ticket statuses, assignee filter, and
 * Shopify Flow workflows (not a tickets.status value).
 */
export const QUEUE_VIEWS = ["mine", "order-updates", ...TICKET_VIEWS] as const;
export type QueueView = (typeof QUEUE_VIEWS)[number];

export function isTicketView(value: string | undefined): value is TicketView {
	return TICKET_VIEWS.includes(value as TicketView);
}

export function isQueueView(value: string | undefined): value is QueueView {
	return QUEUE_VIEWS.includes(value as QueueView);
}

/** Queue list sort. Newest/oldest use received time; last updated uses ticket.updatedAt. */
export const QUEUE_SORTS = ["newest", "oldest", "updated"] as const;
export type QueueSort = (typeof QUEUE_SORTS)[number];

export const QUEUE_SORT_LABELS: Record<QueueSort, string> = {
	newest: "Newest first",
	oldest: "Oldest first",
	updated: "Last updated",
};

export function isQueueSort(value: string | undefined): value is QueueSort {
	return QUEUE_SORTS.includes(value as QueueSort);
}

export type TicketAssignee = {
	id: string;
	name: string | null;
	email: string;
};

export type TicketAlertSnapshot = {
	userId: string;
	openTicketIds: string[];
	myTickets: Array<{
		id: string;
		latestInboundAt: string | null;
	}>;
};

export type QueueTicketItem = {
	id: string;
	ticketNumber: string;
	/** Lifecycle status. Search results can span more than one queue. */
	ticketStatus: TicketView;
	customerName: string | null;
	customerEmail: string;
	receivedAt: string;
	queueStatus: QueueStatus;
	/** Agent currently assigned to this ticket. Null when unassigned. */
	assignedTo: TicketAssignee | null;
	/** false => "no order match" shown in place of the ticket number, red-dashed rail */
	orderMatched: boolean;
	/** true => amber warning triangle next to the wait time */
	hasWarning: boolean;
	/** Short summary chips under the name, e.g. ["Subscription cancel", "Send to you", "Recharge cancel"] */
	tags: string[];
	/** AI read of the customer message. Shown as a one-line preview on the row. */
	aiSummary: string | null;
	/** Matched Shopify order total. Null when unmatched or the order could not be loaded. */
	orderTotal: number | null;
	/** Sum of line-item quantities on the matched order. Null when unmatched. */
	orderItemCount: number | null;
	selectedActionType: ActionType | null;
};

export type OrderTrackingShipment = {
	status: string | null;
	trackingNumber: string | null;
	carrier: string | null;
	trackingUrl: string | null;
	estimatedDeliveryAt: string | null;
	deliveredAt: string | null;
};

export type TicketOrderItem = {
	name: string;
	quantity: number;
	price: number | null;
};

export type TicketOrderSummary = {
	orderNumber: string;
	status: string;
	total: number | null;
	contents: TicketOrderItem[];
	tracking: OrderTrackingShipment[];
} | null;

export type CustomerStandingTone = "good" | "neutral" | "caution" | "alert";

export type CustomerMonthlyActivity = {
	key: string;
	label: string;
	value: number;
};

export type CustomerShippingAddress = {
	street: string;
	cityLine: string;
};

export type CustomerRecentOrder = {
	id: string;
	name: string;
	createdAt: string;
	total: number;
	fulfillmentStatus: string | null;
	cancelled: boolean;
	isCurrent: boolean;
	adminUrl: string | null;
	/** Present on order-number search results so the agent can confirm the buyer. */
	email?: string | null;
};

export type CustomerLastResolution = {
	at: string;
	kind: "refund" | "replacement";
};

export type CustomerSubscription = {
	provider: string | null;
	status: string;
	planName: string | null;
	nextChargeAt: string | null;
	amount: number | null;
};

export type RechargeSubscriptionSummary = {
	id: number;
	status: string;
	productTitle: string;
	variantTitle: string | null;
	quantity: number;
	price: number | null;
	currency: string;
	nextChargeAt: string | null;
	orderIntervalFrequency: number | null;
	orderIntervalUnit: string | null;
	cancelledAt: string | null;
};

export type CustomerProfile = {
	name: string | null;
	/** Shopify Admin customer page. Null when the shop has no matching customer. */
	shopifyAdminUrl: string | null;
	firstName: string | null;
	lastName: string | null;
	initials: string;
	email: string;
	phone: string | null;
	customerSince: string | null;
	orderCount: number;
	mostPopularItem: string | null;
	tags: string[];
	ticketCount: number;
	replacementsSent: number;
	refundsSent: number;
	refundsIssued: number;
	/** Refund totals + estimated replacement value. See FLAG in queries.ts. */
	goodwillSpent: number;
	lastResolution: CustomerLastResolution | null;
	lifetimeSpend: number;
	averageOrderValue: number | null;
	lastOrdered: string | null;
	cancelledOrderCount: number;
	refundedOrderCount: number;
	refundRate: number | null;
	highRiskOrderCount: number;
	subscriberStatus: string | null;
	rfmGroup: string | null;
	predictedSpend: string | null;
	/** Shopify Customer.note — confirm this is the intended merchant-note source. */
	shopifyNote: string | null;
	shippingAddress: CustomerShippingAddress | null;
	monthlyActivity: CustomerMonthlyActivity[];
	recentOrders: CustomerRecentOrder[];
	subscription: CustomerSubscription | null;
	/** Live Recharge subscriptions for this customer. Empty when none or Recharge is unset. */
	subscriptions: RechargeSubscriptionSummary[];
	rechargeConfigured: boolean;
	standing: {
		label: string;
		summary: string;
		tone: CustomerStandingTone;
	};
};

export type TicketThreadAttachment = {
	id: string;
	filename: string;
	contentType: string;
	url: string | null;
};

export type TicketRemark = {
	id: string;
	body: string;
	createdAt: string | null;
	/** Agent who wrote the remark. Null on older remarks stored without an author. */
	authorName: string | null;
};

/** HTML and signed attachment URLs, streamed after the text shell. */
export type ThreadRich = {
	htmlById: Record<string, string | null>;
	urlById: Record<string, string | null>;
};

export type TicketThreadMessage = {
	id: string;
	role: "customer" | "support";
	body: string;
	html?: string | null;
	sentAt: string;
	fromEmail: string | null;
	fromName: string | null;
	to: { email: string; name: string | null }[];
	cc: { email: string; name: string | null }[];
	bcc: { email: string; name: string | null }[];
	attachments?: TicketThreadAttachment[];
};

export type CustomerContextCount = {
	type: string;
	label: string;
	count: number;
};

export type CustomerContextShopifyFacts = {
	orderCount: number;
	lifetimeSpend: number;
	currencyCode: string | null;
	rfmGroup: string | null;
	subscriberStatus: string | null;
};

/** Email counts and the stored portrait for one customer address. */
export type CustomerContextView = {
	emailCount: number;
	countsByType: CustomerContextCount[];
	followUpCount: number;
	kind: string | null;
	summary: string | null;
	/** Shopify buying habits set next to email history. One sentence to a short paragraph. */
	comparison: string | null;
	habits: string[];
	shopify: CustomerContextShopifyFacts | null;
	/** True once a portrait run has stored a Shopify snapshot, including a miss. */
	shopifyChecked: boolean;
	stale: boolean;
};

export type TicketDetail = {
	id: string;
	ticketNumber: string;
	customerName: string | null;
	customerEmail: string;
	isFirstTimeCustomer: boolean;
	receivedAt: string;
	subjectTag: string;
	customerMessagePreview: string;
	customerMessageBody: string;
	messages: TicketThreadMessage[];
	customerProfile: CustomerProfile;
	order: TicketOrderSummary;
	/** Numeric Shopify order id used to fetch the live Admin API order. */
	shopifyOrderId: string | null;
	/** Shopify customer email used for the profile sidebar when no order is linked. */
	shopifyCustomerEmail: string | null;
	/** Live Shopify order for the matched ticket, already loaded on the server. */
	shopifyOrder: import("./shopify-order").Order | null;
	shopifyAdminUrl: string | null;
	category: string | null;
	approvalOutcome: {
		headline: string;
		description: string[];
		warning: {
			title: string;
			subtitle: string;
			why: string;
		} | null;
	};
	replyDraft: string | null;
	selectedActionType: ActionType | null;
	actionId: string | null;
	/** Dollar amount. Set when the pending action is `issue_refund`. */
	refundAmount: number | null;
	/** Line-item indexes included in the refund. Null means every item. */
	refundItemIndexes: number[] | null;
	/** Units to refund for each selected line. Null means the full refundable quantity. */
	refundItemQuantities: ItemQuantitySelection[] | null;
	/** Line-item indexes included in the replacement. Null means every item. */
	replacementItemIndexes: number[] | null;
	/** Units to replace for each selected line. Null means the ordered quantity. */
	replacementItemQuantities: ItemQuantitySelection[] | null;
	/** Whether shipping is included in the pending refund. Defaults to true. */
	includeShipping: boolean | null;
	/** Whether the order discount is applied to the pending refund. Defaults to true. */
	includeDiscount: boolean | null;
	/** Admin chosen for `escalate_to_human`. Null until one is picked. */
	escalateToUserId: string | null;
	/** Recharge subscription selected on `manage_subscription`. */
	subscriptionId: number | null;
	subscriptionOperation: "pause" | "cancel" | null;
	pauseMonths: 1 | 2 | 3 | null;
	/** Internal notes for the reviewing agent. Empty when none are set. */
	remarks: TicketRemark[];
	/** Agent currently assigned to this ticket. Null when unassigned. */
	assignedTo: TicketAssignee | null;
	/** Queue lifecycle: open, snoozed, closed, spam, or trash. */
	ticketStatus: TicketView;
	/** Gmail web URL for this thread. Null for web-form tickets. */
	gmailUrl: string | null;
	/** Executed Shopify refund / replacement / cancel from this ticket. */
	orderResolutions: TicketOrderResolution[];
	/** e.g. "T-10" — minutes until this ticket's SLA target. Null when there isn't one. */
	slaLabel: string | null;
};

export type TicketOrderResolution = {
	id: string;
	type: "issue_refund" | "issue_replacement" | "cancel_order";
	status: "done" | "failed";
	executedAt: string | null;
	summary: string;
	amount: string | null;
	replacementOrderName: string | null;
	replacementAdminUrl: string | null;
	failureReason: string | null;
};
