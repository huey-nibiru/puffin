import { TicketQueueList } from "./ticket-queue-list";
import { TicketDetailPanel } from "./ticket-detail-panel";
import { TicketMessagePanel } from "./ticket-message-panel";
import { canEditTicket } from "./can-edit-ticket";
import { getQueueStaff, getTicketDetail } from "./queries";
import { auth } from "@/lib/auth";
import type { QueueView } from "./queue-types";
import { TicketReadTracker } from "./ticket-alerts";
import { Suspense } from "react";

type TicketQueueViewProps = {
	selectedTicketId?: string;
	view?: QueueView;
};

/**
 * Queue chrome only (list + message + detail sidebar), not the outer sidebar.
 */
export function TicketQueueView({
	selectedTicketId,
	view = "open",
}: TicketQueueViewProps) {
	return (
		<div className="flex h-full min-h-0 flex-1 flex-col">
			<TicketReadTracker ticketId={selectedTicketId} />
			<div className="flex min-h-0 flex-1 overflow-hidden">
				<Suspense fallback={<QueueListFallback />}>
					<TicketQueueList selectedTicketId={selectedTicketId} view={view} />
				</Suspense>
				{selectedTicketId ? (
					<Suspense fallback={<SelectedTicketFallback />}>
						<SelectedTicketPanes ticketId={selectedTicketId} />
					</Suspense>
				) : (
					<div className="flex flex-1 items-center justify-center text-sm text-zinc-400">
						Select a ticket from the queue to see the details.
					</div>
				)}
			</div>
		</div>
	);
}

function QueueListFallback() {
	return (
		<div className="flex h-full w-[380px] shrink-0 flex-col border-r border-zinc-200 bg-white">
			<div className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				Queue
			</div>
			<div className="flex flex-1 items-center justify-center text-sm text-zinc-400">
				Loading tickets…
			</div>
		</div>
	);
}

function SelectedTicketFallback() {
	return (
		<>
			<div className="flex flex-1 items-center justify-center text-sm text-zinc-400">
				Loading ticket…
			</div>
			<aside className="h-full w-[380px] shrink-0 border-l border-zinc-200 bg-surface-muted" />
		</>
	);
}

async function SelectedTicketPanes({ ticketId }: { ticketId: string }) {
	const [ticket, staff, session] = await Promise.all([
		getTicketDetail(ticketId),
		getQueueStaff(),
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
				assignableUsers={staff.assignableUsers}
				ticketStatus={ticket.ticketStatus}
			/>
			<TicketDetailPanel
				ticket={ticket}
				admins={staff.admins}
				canEdit={canEdit}
			/>
		</>
	);
}
