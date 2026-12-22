import { TicketQueueList } from "./ticket-queue-list";
import { TicketDetailPanel } from "../detail/ticket-detail-panel";
import { TicketMessagePanel } from "../detail/ticket-message-panel";
import { TicketMobileProvider } from "../shell/ticket-mobile";
import { canEditTicket } from "../_shared/can-edit-ticket";
import { getQueueStaff, getThreadRich, getTicketDetail, getTicketThread } from "./queries";
import { auth } from "@/lib/auth";
import { bindRequestWorkspace, currentBrand } from "@/lib/workspace";
import type { QueueSort, QueueView } from "../_shared/queue-types";
import {
	appendTicketViewQuery,
	type TicketViewFilter,
	type TicketViewQuery,
} from "./ticket-view-filters";
import { TicketReadTracker } from "../shell/ticket-alerts";
import { Suspense } from "react";
import Link from "next/link";
import { cn } from "../_shared/cn";

type TicketQueueViewProps = {
	selectedTicketId?: string;
	view?: QueueView;
	sort?: QueueSort;
	search?: string;
	viewQuery?: TicketViewQuery | null;
	viewFilter?: TicketViewFilter | null;
};

/**
 * Queue chrome only (list + message + detail sidebar), not the outer sidebar.
 */
export function TicketQueueView({
	selectedTicketId,
	view = "open",
	sort = "newest",
	search = "",
	viewQuery = null,
	viewFilter = null,
}: TicketQueueViewProps) {
	return (
		<div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
			<TicketReadTracker ticketId={selectedTicketId} />
			<div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
				<Suspense fallback={<QueueListFallback selectedTicketId={selectedTicketId} />}>
					<TicketQueueList
						selectedTicketId={selectedTicketId}
						view={view}
						sort={sort}
						search={search}
						viewQuery={viewQuery}
						viewFilter={viewFilter}
					/>
				</Suspense>
				{selectedTicketId ? (
					<Suspense fallback={<SelectedTicketFallback />}>
						<SelectedTicketPanes
							ticketId={selectedTicketId}
							view={view}
							sort={sort}
							search={search}
							viewQuery={viewQuery}
						/>
					</Suspense>
				) : (
					<div className="hidden flex-1 items-center justify-center text-sm text-zinc-400 lg:flex">
						Select a ticket from the queue to see the details.
					</div>
				)}
			</div>
		</div>
	);
}

function QueueListFallback({
	selectedTicketId,
}: {
	selectedTicketId?: string;
}) {
	return (
		<div
			className={cn(
				"flex h-full min-w-0 w-full max-w-full flex-col border-r border-zinc-200 bg-surface lg:w-[380px] lg:max-w-none lg:shrink-0",
				selectedTicketId && "max-lg:hidden",
			)}>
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
			<div
				aria-busy="true"
				className="ticket-message-panel flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
				<div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-1 lg:px-6">
					<div className="h-5 w-40 animate-pulse rounded bg-zinc-100" />
					<p className="text-sm text-zinc-400">Loading ticket…</p>
				</div>
				<div className="min-h-0 flex-1" />
				{/* Same composer slot the message panel reserves, so the thread doesn't jump in. */}
				<div className="h-[180px] shrink-0 border-t border-zinc-100 lg:h-[280px]" />
			</div>
			<DetailPanelFallback />
		</>
	);
}

function DetailPanelFallback() {
	return (
		<div className="hidden h-full shrink-0 lg:flex">
			<aside className="h-full w-[380px] border-l border-zinc-200 bg-surface-muted" />
			<aside className="h-full w-[var(--sidebar-icon-bar)] border-l border-zinc-200 bg-surface" />
		</div>
	);
}

function queueHref(
	view: QueueView,
	sort: QueueSort,
	search?: string,
	viewQuery?: TicketViewQuery | null,
) {
	const params = new URLSearchParams();
	if (search) {
		params.set("q", search);
	} else {
		params.set("view", view);
		appendTicketViewQuery(params, viewQuery);
	}
	if (sort !== "newest") params.set("sort", sort);
	return `?${params.toString()}`;
}

async function SelectedTicketPanes({
	ticketId,
	view,
	sort,
	search,
	viewQuery,
}: {
	ticketId: string;
	view: QueueView;
	sort: QueueSort;
	search?: string;
	viewQuery?: TicketViewQuery | null;
}) {
	const threadRich = getThreadRich(ticketId);
	const [ticket, staff, session] = await Promise.all([
		getTicketThread(ticketId),
		getQueueStaff(),
		auth(),
	]);

	if (!ticket) {
		return (
			<div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-sm text-zinc-400">
				<p>This ticket couldn't be found.</p>
				<Link href={queueHref(view, sort, search, viewQuery)} className="text-accent hover:underline">
					Back to queue
				</Link>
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
	const closed = ticket.ticketStatus === "closed";
	const canMutate = canEdit && !closed;
	const canEditContents =
		canMutate &&
		ticket.ticketStatus !== "spam" &&
		ticket.ticketStatus !== "trash";

	return (
		<TicketMobileProvider>
			<TicketMessagePanel
				ticketId={ticket.id}
				customerName={ticket.customerName}
				customerEmail={ticket.customerEmail}
				messages={ticket.messages}
				threadRich={threadRich}
				remarks={ticket.remarks}
				replyDraft={ticket.replyDraft}
				canEdit={canMutate}
				assignedTo={ticket.assignedTo}
				currentUserId={currentUserId}
				currentUserRole={currentUserRole}
				assignableUsers={staff.assignableUsers}
				ticketStatus={ticket.ticketStatus}
				gmailUrl={ticket.gmailUrl}
				shopifyOrderId={ticket.shopifyOrderId}
				shopifyCustomerEmail={ticket.shopifyCustomerEmail}
				recentOrders={ticket.customerProfile.recentOrders}
				backHref={queueHref(view, sort, search, viewQuery)}
				storeName={currentBrand()?.supportFromName ?? "Support"}
			/>
			<Suspense fallback={<DetailPanelFallback />}>
				<TicketShopifyDetail ticketId={ticketId} canEdit={canEditContents} />
			</Suspense>
		</TicketMobileProvider>
	);
}

async function TicketShopifyDetail({
	ticketId,
	canEdit,
}: {
	ticketId: string;
	canEdit: boolean;
}) {
	const [ticket, staff, session] = await Promise.all([
		getTicketDetail(ticketId),
		getQueueStaff(),
		auth(),
	]);
	const brand = session?.activeWorkspaceId
		? await bindRequestWorkspace(session.activeWorkspaceId)
		: null;
	if (!ticket) return <DetailPanelFallback />;
	return (
		<TicketDetailPanel
			ticket={ticket}
			admins={staff.admins}
			canEdit={canEdit}
			catalog={brand?.catalog}
		/>
	);
}
