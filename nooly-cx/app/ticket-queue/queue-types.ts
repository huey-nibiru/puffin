import type { ActionType } from "./action-types";

/**
 * These are presentation-layer view models — deliberately decoupled from
 * `db/schema.ts` so the list/detail components don't care where the data
 * comes from. `queries.ts` is the only file responsible for mapping your
 * real `tickets` / `actions` / `replies` rows into these
 * shapes. Adjust the mapping there, not the component props here.
 */

/** Drives the black "NEEDS YOU" pill vs. the quieter status labels. */
export type QueueStatus = "needs_you" | "waiting" | "reply_only";

/** Sidebar views on /main — each maps 1:1 to tickets.status. */
export const TICKET_VIEWS = ["open", "closed", "snoozed", "spam", "trash"] as const;
export type TicketView = (typeof TICKET_VIEWS)[number];

export function isTicketView(value: string | undefined): value is TicketView {
	return TICKET_VIEWS.includes(value as TicketView);
}

export type QueueTicketItem = {
	id: string;
	ticketNumber: string;
	customerName: string | null;
	customerEmail: string;
	receivedAt: string;
	queueStatus: QueueStatus;
	/** false => "no order match" shown in place of the ticket number, red-dashed rail */
	orderMatched: boolean;
	/** true => amber warning triangle next to the wait time */
	hasWarning: boolean;
	/** Short summary chips under the name, e.g. ["Subscription cancel", "Send to you", "Recharge cancel"] */
	tags: string[];
	selectedActionType: ActionType | null;
};

export type TicketOrderSummary = {
	orderNumber: string;
	status: string;
	total: number | null;
	contents: { name: string; quantity: number; price: number | null }[];
} | null;

export type CustomerProfile = {
	name: string | null;
	email: string;
	phone: string | null;
	customerSince: string | null;
	orderCount: number;
	mostPopularItem: string | null;
	tags: string[];
	ticketCount: number;
	replacementsSent: number;
	refundsSent: number;
};

export type TicketThreadAttachment = {
	id: string;
	filename: string;
	contentType: string;
	url: string | null;
};

export type TicketThreadMessage = {
	id: string;
	role: "customer" | "support";
	body: string;
	html?: string | null;
	sentAt: string;
	attachments?: TicketThreadAttachment[];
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
	/** e.g. "T-10" — minutes until this ticket's SLA target. Null when there isn't one. */
	slaLabel: string | null;
};
