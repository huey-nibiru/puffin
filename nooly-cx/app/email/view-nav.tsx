import Link from "next/link";
import { inboxHref } from "./params";
import type { InboxCounts, InboxParams, InboxView } from "./types";

const VIEWS: { id: InboxView; label: string; countKey: keyof InboxCounts }[] = [
	{ id: "all", label: "Inbox", countKey: "all" },
	{ id: "attachments", label: "Has attachments", countKey: "attachments" },
	{ id: "today", label: "Today", countKey: "today" },
	{ id: "week", label: "Last 7 days", countKey: "week" },
];

export function ViewNav({
	params,
	counts,
	layout,
}: {
	params: InboxParams;
	counts: InboxCounts;
	layout: "stack" | "chips";
}) {
	if (layout === "chips") {
		return (
			<div className="flex gap-1.5 overflow-x-auto px-3 py-2 lg:hidden">
				{VIEWS.map((view) => {
					const active = params.view === view.id;
					return (
						<Link
							key={view.id}
							href={inboxHref(params, { view: view.id, page: 1 })}
							title={
								view.id === "today"
									? "Messages since 00:00 UTC"
									: view.id === "week"
										? "Messages from the last 7 days"
										: undefined
							}
							className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium ${
								active
									? "bg-surface text-foreground"
									: "text-zinc-600 hover:bg-surface/80"
							}`}>
							{view.label}
							<span className="ml-1 text-zinc-400">{counts[view.countKey]}</span>
						</Link>
					);
				})}
			</div>
		);
	}

	return (
		<nav aria-label="Email views" className="flex flex-col gap-0.5 p-2">
			{VIEWS.map((view) => {
				const active = params.view === view.id;
				return (
					<Link
						key={view.id}
						href={inboxHref(params, { view: view.id, page: 1 })}
						title={
							view.id === "today"
								? "Messages since 00:00 UTC"
								: view.id === "week"
									? "Messages from the last 7 days"
									: undefined
						}
						className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium ${
							active
								? "bg-surface text-foreground"
								: "text-foreground hover:bg-surface/60"
						}`}>
						<span className="truncate">{view.label}</span>
						<span className="shrink-0 text-[12px] font-medium text-zinc-400">
							{counts[view.countKey]}
						</span>
					</Link>
				);
			})}
		</nav>
	);
}
