import { TicketQueueList } from "./ticket-queue-list";
import { TicketDetailPanel } from "./ticket-detail-panel";
import { TicketMessagePanel } from "./ticket-message-panel";
import { getTicketDetail } from "./queries";
import type { TicketView } from "./queue-types";

type TicketQueueViewProps = {
	selectedTicketId?: string;
	view?: TicketView;
};

/**
 * Queue chrome only (list + message + detail sidebar), not the outer sidebar.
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
					<SelectedTicketPanes ticketId={selectedTicketId} />
				) : (
					<div className="flex flex-1 items-center justify-center text-sm text-zinc-400">
						Select a ticket from the queue to see the details.
					</div>
				)}
			</div>
		</div>
	);
}

async function SelectedTicketPanes({ ticketId }: { ticketId: string }) {
	const ticket = await getTicketDetail(ticketId);

	if (!ticket) {
		return (
			<div className="flex flex-1 items-center justify-center text-sm text-zinc-400">
				This ticket couldn't be found.
			</div>
		);
	}

	return (
		<>
			<TicketMessagePanel
				ticketId={ticket.id}
				customerName={ticket.customerName}
				customerEmail={ticket.customerEmail}
				messages={ticket.messages}
				replyDraft={ticket.replyDraft}
			/>
			<TicketDetailPanel ticket={ticket} />
		</>
	);
}
