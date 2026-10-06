import { getQueueTickets } from "./queries";
import { QueueSortSelect } from "./queue-sort-select";
import { MobileMenuButton } from "../shell/sidebar-client";
import { TicketQueueRow } from "./ticket-queue-row";
import { cn } from "../_shared/cn";
import type { QueueSort, QueueView } from "../_shared/queue-types";
import type { TicketViewFilter, TicketViewQuery } from "./ticket-view-filters";

type TicketQueueListProps = {
	selectedTicketId?: string;
	view?: QueueView;
	sort?: QueueSort;
	search?: string;
	viewQuery?: TicketViewQuery | null;
	viewFilter?: TicketViewFilter | null;
};

export async function TicketQueueList({
	selectedTicketId,
	view = "open",
	sort = "newest",
	search = "",
	viewQuery = null,
	viewFilter = null,
}: TicketQueueListProps) {
	const tickets = await getQueueTickets(view, sort, search, viewFilter);

	return (
		<div
			className={cn(
				"flex h-full min-w-0 w-full max-w-full flex-col border-r border-zinc-200 bg-surface lg:w-[380px] lg:max-w-none lg:shrink-0",
				selectedTicketId && "max-lg:hidden",
			)}>
			<div className="flex min-w-0 items-center justify-between gap-2 px-4 py-2.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				<span className="flex min-w-0 items-center gap-2">
					<MobileMenuButton />
					<span className="truncate">
						{search
							? "Results"
							: viewQuery?.name
								? viewQuery.name
								: view === "mine"
									? "My tickets"
									: view === "order-updates"
										? "Order updates"
										: "Queue"}{" "}
						· {tickets.length}
					</span>
				</span>
				<QueueSortSelect
					sort={sort}
					view={view}
					selectedTicketId={selectedTicketId}
					search={search}
					viewQuery={viewQuery}
				/>
			</div>

			{tickets.length === 0 ? (
				<div className="px-4 py-10 text-center text-sm text-zinc-500">
					{search ? (
						<p className="break-all">No tickets match “{search}”.</p>
					) : viewQuery ? (
						"No tickets match this view."
					) : view === "mine" ? (
						"No tickets assigned to you."
					) : view === "order-updates" ? (
						"No order updates right now."
					) : (
						"No tickets match this view."
					)}
				</div>
			) : (
				<ul className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
					{tickets.map((ticket) => (
						<TicketQueueRow
							key={ticket.id}
							ticket={ticket}
							isSelected={ticket.id === selectedTicketId}
							view={view}
							sort={sort}
							search={search}
							viewQuery={viewQuery}
						/>
					))}
				</ul>
			)}

		</div>
	);
}
