import { db } from "@/db";
import type { Action, Ticket } from "@/db/schema";
import type { ActionType } from "./action-types";
import type {
	QueueFilter,
	QueueStatus,
	QueueTicketItem,
	TicketDetail,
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

function pickPendingAction(actions: Action[]): Action | null {
	const pending = actions.find((action) => action.status === "pending_approval");
	return pending ?? actions[0] ?? null;
}

function toQueueStatus(ticket: Ticket, pendingAction: Action | null): QueueStatus {
	// TODO: replace with real signals once you have them (e.g. a
	// `requiresHuman` flag on the action, or a `category` column on the
	// ticket for "not support" routing). This is a reasonable first pass
	// using only fields we know exist today.
	if (ticket.status === "awaiting_approval") return "needs_you";
	if (pendingAction?.type === "escalate_to_human") return "needs_you";
	if (pendingAction?.type === "send_info_reply" || pendingAction?.type === "send_tracking_info") {
		return "reply_only";
	}
	if (pendingAction?.type === "no_action_needed") return "not_support";
	return "waiting";
}

function toTags(ticket: Ticket, pendingAction: Action | null): string[] {
	// TODO: swap for real detected-intent tags once classification writes
	// them somewhere queryable. Falling back to subject line for now.
	const tags: string[] = [];
	if (ticket.subject) tags.push(ticket.subject);
	if (pendingAction) tags.push(ACTION_TYPE_TAG_LABELS[pendingAction.type] ?? pendingAction.type);
	return tags;
}

// Short, list-row-friendly phrasing for each action type. Feel free to
// merge this into ACTION_TYPE_LABELS in action-types.ts if you'd rather
// keep one source of truth.
const ACTION_TYPE_TAG_LABELS: Partial<Record<ActionType, string>> = {
	issue_refund: "Issue refund",
	issue_replacement: "Send replacement",
	resend_item: "Resend item",
	apply_discount_code: "Apply discount",
	fix_discount_code: "Fix discount code",
	send_tracking_info: "Send tracking",
	send_info_reply: "Send info reply",
	escalate_to_human: "Send to you",
	no_action_needed: "No action needed",
};

function matchesFilter(item: QueueTicketItem, filter: QueueFilter): boolean {
	switch (filter) {
		case "needs_review":
			return item.queueStatus === "needs_you";
		case "escalations":
			return !item.orderMatched || item.hasWarning;
		case "low_risk":
			return item.orderMatched && !item.hasWarning && item.queueStatus !== "needs_you";
		case "all":
		default:
			return true;
	}
}

export async function getQueueTickets(
	filter: QueueFilter = "all",
	search?: string,
): Promise<QueueTicketItem[]> {
	const rows = await db.query.tickets.findMany({
		orderBy: (tickets, { asc }) => [asc(tickets.receivedAt)], // "oldest first", per the mockup
		with: {
			actions: {
				orderBy: (actions, { desc }) => [desc(actions.createdAt)],
			},
			// TODO: add your orders_cache relation here once it's named, e.g.
			// order: true,
		},
	});

	const items: QueueTicketItem[] = rows.map((ticket) => {
		const pendingAction = pickPendingAction(ticket.actions);
		const orderMatched = Boolean((ticket as { orderId?: string | null }).orderId);

		return {
			id: ticket.id,
			ticketNumber: ticket.id.slice(0, 5), // TODO: swap for a real ticket number column if you add one
			customerName: ticket.customerName,
			customerEmail: ticket.customerEmail,
			receivedAt: ticket.receivedAt.toISOString(),
			queueStatus: toQueueStatus(ticket, pendingAction),
			orderMatched,
			hasWarning: !orderMatched,
			tags: toTags(ticket, pendingAction),
			selectedActionType: pendingAction?.type ?? null,
		};
	});

	const filtered = items.filter((item) => matchesFilter(item, filter));

	if (!search?.trim()) return filtered;

	const needle = search.trim().toLowerCase();
	return filtered.filter(
		(item) =>
			item.customerName?.toLowerCase().includes(needle) ||
			item.customerEmail.toLowerCase().includes(needle) ||
			item.ticketNumber.toLowerCase().includes(needle),
	);
}

export async function getQueueWaitingOnYouCount(): Promise<number> {
	const items = await getQueueTickets("all");
	return items.filter((item) => item.queueStatus === "needs_you").length;
}

export async function getTicketDetail(ticketId: string): Promise<TicketDetail | null> {
	const ticket = await db.query.tickets.findFirst({
		where: (tickets, { eq }) => eq(tickets.id, ticketId),
		with: {
			actions: {
				orderBy: (actions, { desc }) => [desc(actions.createdAt)],
			},
			// TODO: order: true, replies: true — once those relations exist
		},
	});

	if (!ticket) return null;

	const pendingAction = pickPendingAction(ticket.actions);
	const orderMatched = Boolean((ticket as { orderId?: string | null }).orderId);

	// TODO: pull this from the ticket's raw inbound email body once that
	// column is available (e.g. `ticket.messageBody`). Falling back to the
	// subject so the panel still renders something meaningful today.
	const messageBody = (ticket as { messageBody?: string }).messageBody ?? ticket.subject ?? "";

	return {
		id: ticket.id,
		ticketNumber: ticket.id.slice(0, 5),
		customerName: ticket.customerName,
		customerEmail: ticket.customerEmail,
		isFirstTimeCustomer: (ticket as { isFirstTimeCustomer?: boolean }).isFirstTimeCustomer ?? false,
		receivedAt: ticket.receivedAt.toISOString(),
		subjectTag: ticket.subject ?? "General inquiry",
		customerMessagePreview: messageBody.slice(0, 60),
		customerMessageBody: messageBody,
		order: orderMatched
			? {
					// TODO: replace with the real orders_cache row
					orderNumber: ticket.id.slice(0, 5),
					status: "unknown",
					contents: [],
				}
			: null,
		detectedReason: {
			// TODO: this is the AI classifier's output — wire to wherever
			// that gets persisted (likely a column on `actions`).
			summary: pendingAction ? (ACTION_TYPE_TAG_LABELS[pendingAction.type] ?? pendingAction.type) : "Needs triage",
			detail: orderMatched ? "Matched to order" : "No order match",
		},
		approvalOutcome: {
			headline: pendingAction?.type === "escalate_to_human" ? "Needs your judgment" : "Ready to send",
			description: [],
			warning: orderMatched
				? null
				: {
						title: "No order match",
						subtitle: "Confirm the customer manually",
						why: "We couldn't confidently match this ticket to a Shopify order.",
					},
		},
		replyDraft: (pendingAction as { replyDraft?: string } | null)?.replyDraft ?? null,
		selectedActionType: pendingAction?.type ?? null,
		actionId: pendingAction?.id ?? null,
		slaLabel: null, // TODO: compute from your SLA target once you track one
	};
}
