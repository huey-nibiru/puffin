import Link from "next/link";
import { inboxHref } from "./params";
import type { InboxCounts, InboxParams, InboxView } from "./types";

const VIEWS: { id: InboxView; label: string; countKey: keyof InboxCounts }[] = [
	{ id: "all", label: "Inbox", countKey: "all" },
	{ id: "tickets", label: "Detected Ticket", countKey: "tickets" },
	{ id: "attachments", label: "Has attachments", countKey: "attachments" },
	{ id: "today", label: "Today", countKey: "today" },
	{ id: "week", label: "Last 7 days", countKey: "week" },
];

export function ViewNav({
	params,
	counts,
	toHref = inboxHref,
	allLabel = "Inbox",
}: {
	params: InboxParams;
	counts: InboxCounts;
	toHref?: (params: InboxParams, patch?: Partial<InboxParams>) => string;
	allLabel?: string;
}) {
	return (
		<div className="flex gap-1.5 overflow-x-auto px-3 py-2">
			{VIEWS.map((view) => {
				const active = params.view === view.id;
				return (
					<Link
						key={view.id}
						href={toHref(params, { view: view.id, page: 1 })}
						title={
							view.id === "tickets"
								? "Conversations triage linked to a ticket"
								: view.id === "today"
									? "Messages since 00:00 UTC"
									: view.id === "week"
										? "Messages from the last 7 days"
										: undefined
						}
						className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium ${
							active
								? "bg-zinc-200 text-foreground dark:bg-zinc-700"
								: "text-zinc-600 hover:bg-surface/80"
						}`}>
						{view.id === "all" ? allLabel : view.label}
						<span className="ml-1 text-zinc-400">{counts[view.countKey]}</span>
					</Link>
				);
			})}
		</div>
	);
}
