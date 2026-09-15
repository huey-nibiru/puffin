import { TicketQueueList } from "./ticket-queue-list";
import { TicketDetailPanel } from "./ticket-detail-panel";
import { TicketMessagePanel } from "./ticket-message-panel";
import { canEditTicket } from "./can-edit-ticket";
import { getAdminUsers, getAssignableUsers, getTicketDetail } from "./queries";
import { auth } from "@/lib/auth";
import type { QueueView } from "./queue-types";

type TicketQueueViewProps = {
	selectedTicketId?: string;
	view?: QueueView;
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
			<div className="flex min-h-0 flex-1 overflow-hidden">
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
	const [ticket, assignableUsers, admins, session] = await Promise.all([
		getTicketDetail(ticketId),
		getAssignableUsers(),
		getAdminUsers(),
		auth(),
	]);

	if (!ticket) {
		return (
			<div className="flex flex-1 items-center justify-center text-sm text-zinc-400">
				This ticket couldn't be found.
			</div>
		);
	}

	const currentUserId = session?.user?.id ?? null;
	const currentUserRole = session?.role ?? null;
	const canEdit = canEditTicket({
		assignedToId: ticket.assignedTo?.id,
		userId: currentUserId,
		role: currentUserRole,
	});

	return (
		<>
			<TicketMessagePanel
				ticketId={ticket.id}
				customerName={ticket.customerName}
				customerEmail={ticket.customerEmail}
				messages={ticket.messages}
				remarks={ticket.remarks}
				replyDraft={ticket.replyDraft}
				canEdit={canEdit}
				assignedTo={ticket.assignedTo}
				currentUserId={currentUserId}
				currentUserRole={currentUserRole}
				assignableUsers={assignableUsers}
				ticketStatus={ticket.ticketStatus}
			/>
			<TicketDetailPanel
				ticket={ticket}
				admins={admins}
				canEdit={canEdit}
			/>
		</>
	);
}
