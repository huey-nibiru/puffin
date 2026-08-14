import Link from "next/link";
import { cn } from "./cn";
import { formatWaitingSince } from "./format";
import { WarningTriangleIcon } from "./icons";
import type { QueueFilter, QueueStatus, QueueTicketItem } from "./queue-types";

type TicketQueueRowProps = {
	ticket: QueueTicketItem;
	isSelected: boolean;
	filter: QueueFilter;
	search?: string;
};

export function TicketQueueRow({
	ticket,
	isSelected,
	filter,
	search,
}: TicketQueueRowProps) {
	const params = new URLSearchParams();
	params.set("ticket", ticket.id);
	params.set("filter", filter);
	if (search) params.set("q", search);

	return (
		<li>
			<Link
				href={`?${params.toString()}`}
				className={cn(
					"block border-b border-zinc-100 py-3 pl-3.5 pr-4 transition-colors last:border-b-0",
					getRailClass(ticket),
					isSelected ? "bg-zinc-50" : "hover:bg-zinc-50/60",
				)}>
				<div className="flex items-start justify-between gap-3">
					<div className="flex min-w-0 items-baseline gap-2">
						<p className="truncate text-[13px] font-semibold text-black">
							{ticket.customerName ?? ticket.customerEmail}
						</p>
						{ticket.orderMatched ? (
							<span className="shrink-0 font-mono text-[11px] text-zinc-400">
								#{ticket.ticketNumber}
							</span>
						) : (
							<span className="shrink-0 text-[11px] italic text-zinc-400">
								no order match
							</span>
						)}
					</div>

					<div className="flex shrink-0 flex-col items-end gap-0.5">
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
						<StatusLabel status={ticket.queueStatus} />
					</div>
				</div>

				{ticket.tags.length > 0 && (
					<p className="mt-1 truncate text-[12px] text-zinc-500">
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
	if (
		ticket.queueStatus === "not_support" ||
		ticket.queueStatus === "reply_only"
	) {
		return "border-l-[3px] border-transparent";
	}
	return "border-l-[3px] border-[#D9F24A] shadow-[inset_10px_0_16px_-12px_rgba(217,242,74,0.9)]";
}

function StatusLabel({ status }: { status: QueueStatus }) {
	if (status === "needs_you") {
		return (
			<span className="rounded bg-black px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white">
				Needs you
			</span>
		);
	}

	const label: Record<Exclude<QueueStatus, "needs_you">, string> = {
		waiting: "Waiting",
		not_support: "Not support",
		reply_only: "Reply only",
	};

	return (
		<span className="text-[9px] font-medium uppercase tracking-wide text-zinc-400">
			{label[status]}
		</span>
	);
}
