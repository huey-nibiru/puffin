import type { ActionType } from "./action-types";

/**
 * These are presentation-layer view models — deliberately decoupled from
 * `db/schema.ts` so the list/detail components don't care where the data
 * comes from. `queries.ts` is the only file responsible for mapping your
 * real `tickets` / `actions` / `orders_cache` / `replies` rows into these
 * shapes. Adjust the mapping there, not the component props here.
 */

/** Drives the black "NEEDS YOU" pill vs. the quieter status labels. */
export type QueueStatus = "needs_you" | "waiting" | "not_support" | "reply_only";

export const QUEUE_FILTERS = ["all", "needs_review", "low_risk", "escalations"] as const;
export type QueueFilter = (typeof QUEUE_FILTERS)[number];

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
	contents: { name: string; quantity: number }[];
} | null;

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
	order: TicketOrderSummary;
	detectedReason: {
		summary: string;
		detail: string;
	};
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
	/** e.g. "T-10" — minutes until this ticket's SLA target. Null when there isn't one. */
	slaLabel: string | null;
};
