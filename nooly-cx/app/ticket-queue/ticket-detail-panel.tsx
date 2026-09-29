"use client";

import { formatWaitingSince } from "./format";
import { CloseIcon, ExternalLinkIcon } from "./icons";
import { cn } from "./cn";
import { useTicketMobile } from "./ticket-mobile";
import { CustomerProfileCard } from "./customer-profile-card";
import { isSubscriptionAction } from "./action-types";
import { CancelOrderCard } from "./cancel-order-card";
import { DetectedReasonCardClient } from "./detected-reason-card-client";
import { ManageSubscriptionCard } from "./manage-subscription-card";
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
	const { detailsOpen, closeDetails } = useTicketMobile();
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
		<aside
			className={cn(
				"ticket-detail-panel flex h-full min-h-0 w-full shrink-0 flex-col overflow-clip border-l border-zinc-200 bg-surface-muted lg:w-[380px]",
				"max-lg:fixed max-lg:inset-0 max-lg:z-40 max-lg:border-l-0 max-lg:transition-transform",
				detailsOpen
					? "max-lg:translate-x-0"
					: "max-lg:pointer-events-none max-lg:invisible max-lg:translate-x-full",
			)}>
			<div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
				<div className="flex items-center justify-between gap-2">
					<div className="flex min-w-0 items-center gap-2">
						<button
							type="button"
							onClick={closeDetails}
							aria-label="Close ticket details"
							className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-surface/70 lg:hidden">
							<CloseIcon className="h-4 w-4" />
						</button>
						<h2 className="truncate text-base font-semibold tracking-tight text-foreground">
							Ticket Details
						</h2>
					</div>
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
					{isSubscriptionAction(ticket.selectedActionType) ? (
						<ManageSubscriptionCard
							ticketId={ticket.id}
							actionId={ticket.actionId}
							subscriptions={ticket.customerProfile.subscriptions}
							rechargeConfigured={ticket.customerProfile.rechargeConfigured}
							subscriptionId={ticket.subscriptionId}
							operation={ticket.subscriptionOperation}
							pauseMonths={ticket.pauseMonths}
							canEdit={canEdit}
						/>
					) : ticket.selectedActionType === "cancel_order" ? (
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
							refundAmount={ticket.refundAmount}
							refundItemIndexes={ticket.refundItemIndexes}
							refundItemQuantities={ticket.refundItemQuantities}
							replacementItemIndexes={ticket.replacementItemIndexes}
							replacementItemQuantities={ticket.replacementItemQuantities}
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
