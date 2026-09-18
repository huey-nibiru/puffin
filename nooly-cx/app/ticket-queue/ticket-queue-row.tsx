"use client";

import Link from "next/link";
import { cn } from "./cn";
import { formatAssigneeName, formatWaitingSince } from "./format";
import { WarningTriangleIcon } from "./icons";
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
		<li>
			<Link
				href={`?${params.toString()}`}
				onClick={() => markTicketRead(ticket.id)}
				className={cn(
					"block border-b border-zinc-100 py-3.5 pl-3.5 pr-4 transition-colors last:border-b-0",
					getRailClass(ticket),
					unread
						? "bg-violet-50 hover:bg-violet-100"
						: isSelected
							? "bg-zinc-200"
							: "hover:bg-zinc-50/60",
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
								<img
									src="/shopify-svg.svg"
									alt=""
									className="h-3.5 w-3.5"
								/>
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
						<span
							className={cn(
								"flex items-center gap-1 font-mono text-[11px]",
								ticket.queueStatus === "needs_you"
									? "text-red-500"
									: "text-zinc-400",
							)}>
							{ticket.hasWarning && (
								<WarningTriangleIcon className="h-3 w-3 text-red-500" />
							)}
							{formatWaitingSince(ticket.receivedAt)}
						</span>
						<AssigneeLabel assignedTo={ticket.assignedTo} />
					</div>
				</div>

				{ticket.tags.length > 0 && (
					<p className="mt-0.5 truncate text-[12px] text-zinc-500">
						{ticket.tags.join(" · ")}
					</p>
				)}
			</Link>
		</li>
	);
}

function getRailClass(ticket: QueueTicketItem) {
	if (ticket.hasWarning) {
		return "border-l-[3px] border-dashed border-red-400 shadow-[inset_10px_0_16px_-12px_rgba(248,113,113,0.9)]";
	}
	if (ticket.queueStatus === "reply_only") {
		return "border-l-[3px] border-transparent";
	}
	return "border-l-[3px] border-[#D9F24A] shadow-[inset_10px_0_16px_-12px_rgba(217,242,74,0.9)]";
}

function AssigneeLabel({ assignedTo }: { assignedTo: TicketAssignee | null }) {
	return (
		<span className="max-w-[120px] truncate rounded bg-[#DCF97B] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-black">
			{assignedTo ? formatAssigneeName(assignedTo) : "Unassigned"}
		</span>
	);
}
