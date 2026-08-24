import { TicketQueueList } from "./ticket-queue-list";
import { TicketDetailPanel } from "./ticket-detail-panel";
import type { TicketView } from "./queue-types";

type TicketQueueViewProps = {
	selectedTicketId?: string;
	view?: TicketView;
};

/**
 * Queue chrome only (list + detail), not the outer sidebar.
 */
export async function TicketQueueView({
	selectedTicketId,
	view = "open",
}: TicketQueueViewProps) {
	return (
		<div className="flex h-full min-h-0 flex-1 flex-col">
			<div className="flex min-h-0 flex-1">
				<TicketQueueList selectedTicketId={selectedTicketId} view={view} />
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
