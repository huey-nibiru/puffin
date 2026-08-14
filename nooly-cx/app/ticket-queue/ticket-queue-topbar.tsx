import Link from "next/link";
import { cn } from "./cn";
import { QueueSearchInput } from "./queue-search";
import { QUEUE_FILTERS, type QueueFilter } from "./queue-types";

const FILTER_LABELS: Record<QueueFilter, string> = {
	all: "All",
	needs_review: "Needs review",
	low_risk: "Low-risk",
	escalations: "Escalations",
};

type TicketQueueTopBarProps = {
	activeFilter: QueueFilter;
	search?: string;
	waitingOnYouCount: number;
};

export function TicketQueueTopBar({ activeFilter, search, waitingOnYouCount }: TicketQueueTopBarProps) {
	return (
		<div className="flex items-center gap-5 border-b border-zinc-200 bg-white px-5 py-3">
			<h1 className="shrink-0 text-[15px] font-semibold tracking-tight text-black">
				Support <span className="text-zinc-300">·</span> Queue
			</h1>

			<nav className="flex items-center gap-1">
				{QUEUE_FILTERS.map((value) => (
					<Link
						key={value}
						href={buildFilterHref(value, search)}
						className={cn(
							"rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
							activeFilter === value ? "bg-black text-white" : "text-zinc-500 hover:text-black",
						)}>
						{FILTER_LABELS[value]}
					</Link>
				))}
			</nav>

			{waitingOnYouCount > 0 && (
				<span className="rounded-full bg-[#D9F24A] px-3 py-1 text-[12px] font-semibold text-black">
					{waitingOnYouCount} waiting on you
				</span>
			)}

			<div className="ml-auto">
				<QueueSearchInput defaultValue={search} />
			</div>
		</div>
	);
}

function buildFilterHref(filter: QueueFilter, search?: string) {
	const params = new URLSearchParams();
	params.set("filter", filter);
	if (search) params.set("q", search);
	return `?${params.toString()}`;
}
