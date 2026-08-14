import { getQueueWaitingOnYouCount } from "./queries";
import { TicketQueueTopBar } from "./ticket-queue-topbar";
import { TicketQueueList } from "./ticket-queue-list";
import { TicketDetailPanel } from "./ticket-detail-panel";
import type { QueueFilter } from "./queue-types";

type TicketQueueViewProps = {
	selectedTicketId?: string;
	filter?: QueueFilter;
	search?: string;
};

/**
 * Drop this into your `/main` (or wherever the queue lives) page component,
 * inside your existing app shell — this renders the queue-specific chrome
 * only (top bar + list + detail), not the outer black sidebar nav.
 */
export async function TicketQueueView({ selectedTicketId, filter = "all", search }: TicketQueueViewProps) {
	const waitingOnYouCount = await getQueueWaitingOnYouCount();

	return (
		<div className="flex h-full min-h-0 flex-1 flex-col">
			<TicketQueueTopBar activeFilter={filter} search={search} waitingOnYouCount={waitingOnYouCount} />
			<div className="flex min-h-0 flex-1">
				<TicketQueueList selectedTicketId={selectedTicketId} filter={filter} search={search} />
				{selectedTicketId ? (
					<TicketDetailPanel ticketId={selectedTicketId} />
				) : (
					<div className="flex flex-1 items-center justify-center text-sm text-zinc-400">
						Select a ticket from the queue to see the details.
					</div>
				)}
			</div>
		</div>
	);
}
