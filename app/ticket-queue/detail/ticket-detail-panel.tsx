"use client";

import { useState } from "react";
import Link from "next/link";
import { formatWaitingSince } from "../_shared/format";
import { CloseIcon, ExternalLinkIcon } from "../_shared/icons";
import { useTicketMobile } from "../shell/ticket-mobile";
import { CustomerProfileCard } from "../action-cards/customer-profile-card";
import { isSubscriptionAction } from "../_shared/action-types";
import { CancelOrderCard } from "../action-cards/cancel-order-card";
import { DetectedReasonCardClient } from "../action-cards/detected-reason-card-client";
import { RefundReplacementCard } from "../action-cards/refund-replacement-card";
import { OrderStatusCard } from "../action-cards/order-status-card";
import { TheirOrderCard } from "../action-cards/their-order-card";
import { LinkTicketRecords } from "./link-ticket-records";
import { TicketDetailActions } from "./ticket-detail-actions";
import { DetailPanelShell } from "./detail-panel-shell";
import { TicketSlackPanel } from "./ticket-slack-panel";
import { RechargeSubscriptionsPanel } from "../action-cards/recharge-subscriptions-panel";
import { ShopifyOrdersPanel } from "../action-cards/shopify-orders-panel";
import type { TicketDetailApp } from "./ticket-integrations-sidebar";
import type { TicketAssignee, TicketDetail } from "../_shared/queue-types";
import { seedShopifyOrderCache } from "../action-cards/use-shopify-order";
import { TicketLabels } from "../_shared/ticket-labels";
import { LanguageBadge } from "../_shared/language-badge";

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
	const { closeDetails } = useTicketMobile();
	const [activeApp, setActiveApp] = useState<TicketDetailApp>("customer");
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
		<DetailPanelShell
			activeApp={activeApp}
			onSelectApp={setActiveApp}
			rechargeConnected={ticket.customerProfile.rechargeConfigured}
			showSlack>
			{activeApp === "customer" ? (
				<>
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
						<LanguageBadge languageCode={ticket.detectedLanguage} />
					</div>

					{ticket.labels && ticket.labels.length > 0 && (
						<div className="mt-2">
							<TicketLabels labels={ticket.labels} />
						</div>
					)}

					{ticket.aiSummary && (
						<div className="mt-3 rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-2">
							<p className="text-[11px] font-medium uppercase tracking-wide text-blue-600">
								AI Summary
							</p>
							<p className="mt-1 text-[13px] leading-snug text-blue-900">
								{ticket.aiSummary}
							</p>
						</div>
					)}

						<div className="mt-4 flex flex-col gap-2">
							<LinkTicketRecords
								ticketId={ticket.id}
								canEdit={canEdit}
								assigned={Boolean(ticket.assignedTo)}
								shopifyOrderId={ticket.shopifyOrderId}
								orderNumber={ticket.order?.orderNumber ?? null}
								customerEmail={ticket.customerEmail}
								shopifyCustomerEmail={ticket.shopifyCustomerEmail}
								profileName={
									ticket.customerProfile.name ?? ticket.customerName
								}
								profileEmail={ticket.customerProfile.email}
							/>

							{ticket.briefingNotes.length > 0 && (
								<div className="rounded-xl border border-zinc-200 bg-surface px-4 py-3">
									<div className="flex items-center justify-between gap-2">
										<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
											What's going on
										</p>
										<Link
											href="/briefing"
											className="text-[12px] font-medium text-zinc-500 underline-offset-2 hover:underline">
											Edit
										</Link>
									</div>
									<ul className="mt-2 flex flex-col gap-2">
										{ticket.briefingNotes.map((note) => (
											<li key={note.id}>
												<p className="text-[13px] leading-snug text-foreground">
													{note.customerMessage}
												</p>
												<p className="mt-0.5 text-[12px] leading-snug text-zinc-500">
													{note.summary}
													{note.matchedLineItems.length > 0
														? ` · ${note.matchedLineItems.join(", ")}`
														: ""}
													{` · through ${note.reviewBy}`}
												</p>
											</li>
										))}
									</ul>
								</div>
							)}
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
							{isSubscriptionAction(ticket.selectedActionType) ? (
								<p className="rounded-xl border border-zinc-200 bg-surface px-4 py-3 text-[13px] leading-snug text-zinc-600">
									{ticket.customerProfile.rechargeConfigured
										? "Pause, renew, or cancel this subscription from the Recharge icon in the sidebar."
										: "Recharge is not connected, so this subscription cannot be changed yet."}
								</p>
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
									customerName={
										ticket.customerName ?? ticket.customerProfile.name
									}
									canEdit={canEdit}
									refreshKey={orderRefreshKey}
								/>
							)}
							<OrderStatusCard
								orderId={ticket.shopifyOrderId}
								resolutions={ticket.orderResolutions}
								refreshKey={orderRefreshKey}
							/>
							<TheirOrderCard
								orderId={ticket.shopifyOrderId}
								refreshKey={orderRefreshKey}
							/>
							<CustomerProfileCard profile={ticket.customerProfile} />
						</div>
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
				</>
			) : activeApp === "slack" ? (
				<>
					<div className="flex items-center gap-2 border-b border-zinc-200 px-5 py-3 lg:hidden">
						<button
							type="button"
							onClick={closeDetails}
							aria-label="Close ticket details"
							className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-surface/70">
							<CloseIcon className="h-4 w-4" />
						</button>
						<span className="text-sm font-medium text-foreground">Slack</span>
					</div>
					<TicketSlackPanel ticketId={ticket.id} />
				</>
			) : activeApp === "recharge" ? (
				<>
					<div className="flex items-center gap-2 border-b border-zinc-200 px-5 py-3 lg:hidden">
						<button
							type="button"
							onClick={closeDetails}
							aria-label="Close ticket details"
							className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-surface/70">
							<CloseIcon className="h-4 w-4" />
						</button>
						<span className="text-sm font-medium text-foreground">Recharge</span>
					</div>
					<RechargeSubscriptionsPanel
						ticketId={ticket.id}
						subscriptions={ticket.customerProfile.subscriptions}
						customerName={ticket.customerName ?? ticket.customerProfile.name}
						customerEmail={ticket.customerEmail}
						canEdit={canEdit}
					/>
				</>
			) : (
				<>
					<div className="flex items-center gap-2 border-b border-zinc-200 px-5 py-3 lg:hidden">
						<button
							type="button"
							onClick={closeDetails}
							aria-label="Close ticket details"
							className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-surface/70">
							<CloseIcon className="h-4 w-4" />
						</button>
						<span className="text-sm font-medium text-foreground">
							Shopify Orders
						</span>
					</div>
					<ShopifyOrdersPanel
						orders={ticket.customerProfile.recentOrders}
						customerName={ticket.customerName ?? ticket.customerProfile.name}
						customerEmail={ticket.customerEmail}
					/>
				</>
			)}
		</DetailPanelShell>
	);
}
