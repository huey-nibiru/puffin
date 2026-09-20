"use client";

import Link from "next/link";
import { cn } from "./cn";
import {
	formatAssigneeName,
	formatCurrency,
	formatInitials,
	formatWaitingSince,
} from "./format";
import { WarningTriangleIcon } from "./icons";
import type { ActionType } from "./action-types";
import type { QueueTicketItem, QueueView, TicketAssignee } from "./queue-types";
import { useTicketAlerts } from "./ticket-alerts";

type TicketQueueRowProps = {
	ticket: QueueTicketItem;
	isSelected: boolean;
	view: QueueView;
};

export function TicketQueueRow({
	ticket,
	isSelected,
	view,
}: TicketQueueRowProps) {
	const { isUnread, markTicketRead } = useTicketAlerts();
	const unread = view === "mine" && isUnread(ticket.id);
	const params = new URLSearchParams();
	params.set("view", view);
	params.set("ticket", ticket.id);

	return (
		<li className="px-1.5">
			<Link
				href={`?${params.toString()}`}
				onClick={() => markTicketRead(ticket.id)}
				className={cn(
					"block py-3.5 pl-3.5 pr-4 transition-colors",
					isSelected
						? "rounded-[10px] border border-[#c8c4f0] bg-selected"
						: cn(
								"border-b border-zinc-100 last:border-b-0",
								getRailClass(ticket),
								unread
									? "bg-violet-50 hover:bg-violet-100"
									: "hover:bg-zinc-50/60",
							),
				)}>
				<div className="flex items-center justify-between gap-3">
					<div className="flex min-w-0 items-center gap-1.5">
						<p className="min-w-0 truncate text-[13px] font-semibold text-black">
							{ticket.customerName ?? ticket.customerEmail}
						</p>
						{ticket.orderMatched && (
							<span
								title="Shopify order matched"
								className="inline-flex shrink-0">
								{/* eslint-disable-next-line @next/next/no-img-element */}
								<img src="/shopify-svg.svg" alt="" className="h-3.5 w-3.5" />
							</span>
						)}
						{ticket.orderMatched ? (
							<span className="shrink-0 font-mono text-[11px] text-zinc-400">
								{ticket.ticketNumber}
							</span>
						) : (
							<span className="shrink-0 text-[11px] italic text-zinc-400">
								no order match
							</span>
						)}
					</div>

					<div className="flex shrink-0 items-center gap-1.5">
						<span className="flex items-center gap-1 font-mono text-[11px] text-zinc-400">
							{ticket.hasWarning && (
								<WarningTriangleIcon className="h-3 w-3 text-red-500" />
							)}
							{formatWaitingSince(ticket.receivedAt)}
						</span>
						<AssigneeLabel assignedTo={ticket.assignedTo} />
					</div>
				</div>

				{ticket.aiSummary && (
					<p className="mt-0.5 truncate text-[12px] text-zinc-500">
						{ticket.aiSummary}
					</p>
				)}

				{(ticket.tags.length > 0 ||
					ticket.assignedTo ||
					ticket.orderTotal != null) && (
					<div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-[10px] border border-[#c8c4f0] bg-selected px-2 py-0.5 text-[#4134cb]">
						<p className="min-w-0 truncate text-[12px]">
							{[
								issueSummaryWord(ticket.selectedActionType, ticket.tags),
								orderItemCountLabel(ticket.orderItemCount),
							]
								.filter(Boolean)
								.join(" · ")}
						</p>
						<p className="text-center text-[12px] font-medium tabular-nums">
							{ticket.orderTotal != null
								? formatCurrency(ticket.orderTotal)
								: ""}
						</p>
						{ticket.assignedTo ? (
							<span
								title={formatAssigneeName(ticket.assignedTo)}
								className="justify-self-end text-[11px] font-semibold tracking-wide">
								{formatInitials(formatAssigneeName(ticket.assignedTo))}
							</span>
						) : (
							<span />
						)}
					</div>
				)}
			</Link>
		</li>
	);
}

const ACTION_SUMMARY_WORD: Record<ActionType, string> = {
	issue_refund: "Refund",
	issue_replacement: "Replacement",
	cancel_order: "Cancel",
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

function getRailClass(ticket: QueueTicketItem) {
	if (ticket.hasWarning) {
		return "border-l-[3px] border-dashed border-red-400 shadow-[inset_10px_0_16px_-12px_rgba(248,113,113,0.9)]";
	}
	return "border-l-[3px] border-transparent";
}

function AssigneeLabel({ assignedTo }: { assignedTo: TicketAssignee | null }) {
	return (
		<span className="max-w-[120px] truncate rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-accent">
			{assignedTo ? formatAssigneeName(assignedTo) : "Unassigned"}
		</span>
	);
}
