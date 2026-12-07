"use client";

import { memo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "../_shared/cn";
import {
	formatAssigneeName,
	formatCurrency,
	formatInitials,
	formatWaitingSince,
} from "../_shared/format";
import type { ActionType } from "../_shared/action-types";
import type {
	QueueSort,
	QueueTicketItem,
	QueueView,
	TicketAssignee,
} from "../_shared/queue-types";
import {
	appendTicketViewQuery,
	type TicketViewQuery,
} from "./ticket-view-filters";
import { useTicketAlerts } from "../shell/ticket-alerts";
import { warmTicketRead } from "./warm-ticket";

/** Matches `staleTimes.dynamic` so a second hover doesn't start another RSC fetch. */
const TICKET_PREFETCH_MS = 10_000;
const warmedTicketHrefs = new Map<string, number>();

function rememberWarmHref(href: string): boolean {
	const warmedAt = warmedTicketHrefs.get(href);
	if (warmedAt != null && Date.now() - warmedAt < TICKET_PREFETCH_MS) return false;
	warmedTicketHrefs.set(href, Date.now());
	return true;
}

type TicketQueueRowProps = {
	ticket: QueueTicketItem;
	isSelected: boolean;
	view: QueueView;
	sort?: QueueSort;
	search?: string;
	viewQuery?: TicketViewQuery | null;
};

export const TicketQueueRow = memo(function TicketQueueRow({
	ticket,
	isSelected,
	view,
	sort = "newest",
	search = "",
	viewQuery = null,
}: TicketQueueRowProps) {
	const router = useRouter();
	const { isUnread, markTicketRead } = useTicketAlerts();
	const unread = view === "mine" && isUnread(ticket.id);
	const params = new URLSearchParams();
	if (search) {
		params.set("q", search);
	} else {
		params.set("view", view);
		appendTicketViewQuery(params, viewQuery);
	}
	if (sort !== "newest") params.set("sort", sort);
	params.set("ticket", ticket.id);
	const href = `?${params.toString()}`;

	function warmTicket() {
		if (isSelected) return;
		if (!rememberWarmHref(href)) return;
		// Viewport prefetch stays off so scrolling the queue doesn't sync every
		// visible thread. This starts the ticket read now; the click joins it
		// instead of opening a second Gmail/Shopify request. The route prefetch
		// lets the click reuse the response when the client cache is still fresh.
		void warmTicketRead(ticket.id).catch(() => {});
		router.prefetch(href, {
			kind: "full",
		} as Parameters<typeof router.prefetch>[1]);
	}

	return (
		<li className="min-w-0 px-1.5">
			<Link
				href={href}
				prefetch={false}
				onMouseEnter={warmTicket}
				onFocus={warmTicket}
				onClick={() => markTicketRead(ticket.id)}
				className={cn(
					"block min-w-0 max-w-full overflow-hidden py-3.5 pl-3.5 pr-3 transition-colors",
					isSelected
						? "rounded-[10px] border border-[#c8c4f0] bg-selected"
						: cn(
								"border-b border-zinc-100 last:border-b-0",
								unread
									? "bg-violet-50 hover:bg-violet-100"
									: "hover:bg-zinc-50/60",
							),
				)}>
				<div className="flex min-w-0 items-start justify-between gap-2">
					<div className="min-w-0 flex-1">
						<p className="truncate text-[13px] font-semibold text-foreground">
							{ticket.customerName ?? ticket.customerEmail}
						</p>
						<div className="mt-0.5 flex min-w-0 items-center gap-1.5">
							{ticket.orderMatched && (
								<span
									title="Shopify order matched"
									className="inline-flex shrink-0">
									{/* eslint-disable-next-line @next/next/no-img-element */}
									<img src="/shopify-svg.svg" alt="" className="h-3.5 w-3.5" />
								</span>
							)}
							{ticket.orderMatched ? (
								<span className="min-w-0 truncate font-mono text-[11px] text-zinc-400">
									{ticket.ticketNumber}
								</span>
							) : (
								<span className="min-w-0 truncate text-[11px] italic text-zinc-400">
									no order match
								</span>
							)}
							{search ? (
								<span className="shrink-0 text-[11px] capitalize text-zinc-400">
									· {ticket.ticketStatus}
								</span>
							) : null}
						</div>
					</div>

					<div className="flex max-w-[40%] shrink-0 flex-col items-end gap-1 pt-0.5">
						<span className="flex items-center gap-1 font-mono text-[11px] text-zinc-400">
							{formatWaitingSince(ticket.receivedAt)}
						</span>
						<AssigneeLabel assignedTo={ticket.assignedTo} />
					</div>
				</div>

				{ticket.aiSummary && (
					<p className="mt-0.5 min-w-0 truncate text-[12px] text-zinc-500 dark:text-white">
						{ticket.aiSummary}
					</p>
				)}

				{(ticket.tags.length > 0 ||
					ticket.assignedTo ||
					ticket.orderTotal != null ||
					!ticket.orderMatched) && (
					<div className="mt-1.5 flex min-w-0 items-center gap-2 rounded-[10px] border border-[#c8c4f0] bg-selected px-2 py-0.5 text-[#4134cb] dark:text-white">
						<p className="min-w-0 flex-1 truncate text-[12px]">
							{[
								issueSummaryWord(ticket.selectedActionType, ticket.tags),
								orderItemCountLabel(ticket.orderItemCount),
							]
								.filter(Boolean)
								.join(" · ")}
						</p>
						{!ticket.orderMatched && (
							<span className="shrink-0 rounded border border-dashed border-red-400 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-red-500">
								unmatched
							</span>
						)}
						{ticket.orderTotal != null && (
							<p className="shrink-0 text-[12px] font-medium tabular-nums">
								{formatCurrency(ticket.orderTotal)}
							</p>
						)}
						{ticket.assignedTo ? (
							<span
								title={formatAssigneeName(ticket.assignedTo)}
								className="shrink-0 text-[11px] font-semibold tracking-wide">
								{formatInitials(formatAssigneeName(ticket.assignedTo))}
							</span>
						) : null}
					</div>
				)}
			</Link>
		</li>
	);
});

const ACTION_SUMMARY_WORD: Record<ActionType, string> = {
	issue_refund: "Refund",
	refund_to_store_credit: "Store Credit",
	issue_replacement: "Replacement",
	reship_order: "Reship",
	cancel_order: "Cancel",
	change_shipping_address: "Change Address",
	modify_order_items: "Modify Order",
	hold_fulfillment: "Hold",
	release_fulfillment_hold: "Release Hold",
	create_draft_order: "Draft Order",
	tag_order: "Tag Order",
	manage_subscription: "Subscription",
	send_tracking_info: "Tracking",
	send_info_reply: "Reply",
	escalate_to_human: "Escalate",
	other: "Other",
};

function issueSummaryWord(
	actionType: ActionType | null,
	tags: string[],
): string {
	if (actionType) return ACTION_SUMMARY_WORD[actionType];
	const source = tags[0] ?? "";
	const word = source.trim().split(/\s+/).at(-1) ?? "";
	return word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : "";
}

function orderItemCountLabel(count: number | null): string {
	if (count == null) return "";
	return count === 1 ? "1 item" : `${count} items`;
}

function AssigneeLabel({ assignedTo }: { assignedTo: TicketAssignee | null }) {
	return (
		<span className="max-w-full truncate rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-accent">
			{assignedTo ? formatAssigneeName(assignedTo) : "Unassigned"}
		</span>
	);
}
