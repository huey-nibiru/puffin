"use client";

import { formatWaitingSince } from "./format";
import { ExternalLinkIcon } from "./icons";
import { CustomerProfileCard } from "./customer-profile-card";
import { CancelOrderCard } from "./cancel-order-card";
import { DetectedReasonCardClient } from "./detected-reason-card-client";
import { RefundReplacementCard } from "./refund-replacement-card";
import { OrderStatusCard } from "./order-status-card";
import { TheirOrderCard } from "./their-order-card";
import { TicketDetailActions } from "./ticket-detail-actions";
import type { TicketAssignee, TicketDetail } from "./queue-types";
import { seedShopifyOrderCache } from "./use-shopify-order";

type TicketDetailPanelProps = {
	ticket: TicketDetail;
	admins: TicketAssignee[];
	canEdit: boolean;
};

export function TicketDetailPanel({
	ticket,
	admins,
	canEdit,
}: TicketDetailPanelProps) {
	seedShopifyOrderCache(
		ticket.shopifyOrderId,
		ticket.shopifyOrder
			? { order: ticket.shopifyOrder, adminUrl: ticket.shopifyAdminUrl }
			: null,
	);
	const orderRefreshKey = ticket.orderResolutions
		.map((row) => row.executedAt ?? row.id)
		.join("|");

	return (
		<aside className="flex h-full min-h-0 w-[380px] shrink-0 flex-col overflow-clip border-l border-zinc-200 bg-surface-muted">
			<div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
				<div className="flex items-baseline justify-between gap-2">
					<h2 className="truncate text-base font-semibold tracking-tight text-black">
						Ticket Details
					</h2>
					<span className="shrink-0 font-mono text-[12px] font-medium text-red-500">
						Waiting {formatWaitingSince(ticket.receivedAt)}
					</span>
				</div>
				{ticket.slaLabel && (
					<p className="mt-1 font-mono text-xs text-zinc-400">
						{ticket.slaLabel}
					</p>
				)}

				<div className="mt-2 flex flex-wrap items-center gap-2">
					<span className="rounded-md border border-zinc-200 px-2.5 py-1 text-[12px] text-zinc-600">
						{ticket.subjectTag}
					</span>
					<span className="flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1 text-[12px] text-zinc-600">
						{ticket.ticketNumber}
						<ExternalLinkIcon className="h-3 w-3 text-zinc-400" />
					</span>
				</div>

				<div className="mt-4">
					<DetectedReasonCardClient
						ticketId={ticket.id}
						actionId={ticket.actionId}
						selectedActionType={ticket.selectedActionType}
						category={ticket.category}
						tracking={ticket.order?.tracking ?? []}
						hasMatchedOrder={Boolean(ticket.order)}
						canEdit={canEdit}
						admins={admins}
						escalateToUserId={ticket.escalateToUserId}
					/>
				</div>
				<div className="mt-4">
					{ticket.selectedActionType === "cancel_order" ? (
						<CancelOrderCard
							ticketId={ticket.id}
							actionId={ticket.actionId}
							orderId={ticket.shopifyOrderId}
							canEdit={canEdit}
							refreshKey={orderRefreshKey}
						/>
					) : (
						<RefundReplacementCard
							ticketId={ticket.id}
							actionId={ticket.actionId}
							selectedActionType={ticket.selectedActionType}
							refundItemIndexes={ticket.refundItemIndexes}
							replacementItemIndexes={ticket.replacementItemIndexes}
							includeShipping={ticket.includeShipping}
							orderId={ticket.shopifyOrderId}
							customerName={ticket.customerName ?? ticket.customerProfile.name}
							canEdit={canEdit}
							refreshKey={orderRefreshKey}
						/>
					)}
				</div>
				<div className="mt-5">
					<OrderStatusCard
						orderId={ticket.shopifyOrderId}
						resolutions={ticket.orderResolutions}
						refreshKey={orderRefreshKey}
					/>
				</div>
				<div className="mt-5">
					<TheirOrderCard
						orderId={ticket.shopifyOrderId}
						refreshKey={orderRefreshKey}
					/>
				</div>
				<CustomerProfileCard profile={ticket.customerProfile} />
			</div>

			{canEdit && (
				<TicketDetailActions
					ticketId={ticket.id}
					actionId={ticket.actionId}
					replyDraft={ticket.replyDraft}
					selectedActionType={ticket.selectedActionType}
					canEdit={canEdit}
				/>
			)}
		</aside>
	);
}
