"use client";

import { useState, type ReactNode } from "react";
import {
	formatCurrency,
	formatShopifyStatus,
	formatWaitingSince,
} from "./format";
import {
	ChevronDownIcon,
	ExternalLinkIcon,
	WarningTriangleIcon,
} from "./icons";
import { DetectedReasonCardClient } from "./detected-reason-card-client";
import { TicketDetailActions } from "./ticket-detail-actions";
import type {
	CustomerProfile,
	CustomerStandingTone,
	TicketAssignee,
	TicketDetail,
} from "./queue-types";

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
	return (
		<aside className="flex h-full w-[380px] shrink-0 flex-col overflow-hidden border-l border-zinc-200 bg-[#f2f3ef]">
			<div className="flex-1 overflow-y-auto px-5 py-5">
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
						refundAmount={ticket.refundAmount}
						refundItemIndexes={ticket.refundItemIndexes}
						replacementItemIndexes={ticket.replacementItemIndexes}
						orderTotal={ticket.order?.total ?? null}
						orderItems={ticket.order?.contents ?? []}
						tracking={ticket.order?.tracking ?? []}
						hasMatchedOrder={Boolean(ticket.order)}
						canEdit={canEdit}
						admins={admins}
						escalateToUserId={ticket.escalateToUserId}
					/>
				</div>
				<div className="mt-5">
					<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						What happens when you approve
					</p>
					<div className="mt-2 rounded-xl border border-zinc-200 bg-white">
						<div className="rounded-t-xl px-4 py-4">
							<p className="text-sm font-semibold text-black">
								{ticket.approvalOutcome.headline}
							</p>
							{ticket.approvalOutcome.description.map((line, index) => (
								<p
									key={index}
									className={`mt-1 text-sm ${index === ticket.approvalOutcome.description.length - 1 ? "font-medium text-black" : "text-zinc-600"}`}>
									{line}
								</p>
							))}
						</div>

						{ticket.approvalOutcome.warning && (
							<div className="border-t border-zinc-100 px-4 py-4 bg-white rounded-b-xl">
								<div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
									<WarningTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
									<div>
										<p className="text-sm font-semibold text-red-700">
											{ticket.approvalOutcome.warning.title}
										</p>
										<p className="text-xs text-red-500/80">
											{ticket.approvalOutcome.warning.subtitle}
										</p>
									</div>
								</div>
								<p className="mt-3 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
									Why
								</p>
								<p className="mt-1 text-sm text-zinc-600">
									{ticket.approvalOutcome.warning.why}
								</p>
							</div>
						)}
					</div>
				</div>

				<div className="mt-5">
					<div className="flex items-center justify-between">
						<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							Their order
						</p>
						{ticket.order && (
							<p className="text-[11px] text-zinc-400">Matched to this order</p>
						)}
					</div>
					<div className="mt-2 rounded-xl border border-zinc-200 bg-white p-4">
						{ticket.order ? (
							<>
								<p className="text-sm font-medium text-black">
									#{ticket.order.orderNumber}{" "}
									<span className="font-normal text-zinc-500">
										· {ticket.order.status}
									</span>
								</p>
								<p className="mt-3 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
									Contents
								</p>
								{ticket.order.contents.length === 0 ? (
									<p className="mt-1 text-sm text-zinc-400">
										No line items on file.
									</p>
								) : (
									<ul className="mt-1 space-y-0.5">
										{ticket.order.contents.map((item, index) => (
											<li
												key={`${item.name}-${index}`}
												className="flex items-baseline justify-between gap-3 text-sm text-zinc-700">
												<span>
													{item.quantity}× {item.name}
												</span>
												<span className="shrink-0 text-zinc-500">
													{item.price == null
														? "—"
														: formatCurrency(item.price)}
												</span>
											</li>
										))}
									</ul>
								)}
							</>
						) : (
							<p className="flex items-center gap-2 text-sm text-zinc-500">
								<WarningTriangleIcon className="h-3.5 w-3.5 text-red-400" />
								No matching order found for this customer.
							</p>
						)}
					</div>
				</div>
				<CustomerProfileSections profile={ticket.customerProfile} />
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

function CustomerProfileSections({ profile }: { profile: CustomerProfile }) {
	const [open, setOpen] = useState(false);

	return (
		<div className="mt-5">
			<div className="rounded-xl border border-zinc-200 bg-white">
				<div className="border-b border-zinc-100 p-4">
					<p className="text-[11px] font-medium uppercase tracking-wide text-black">
						Customer Profile
					</p>
				</div>
				<div
					className={`space-y-3 px-4 py-4 ${open ? "border-b border-zinc-100" : ""}`}>
					<ProfileField label="Name" value={profile.name ?? "—"} />
					<ProfileField label="Email" value={profile.email} />
					<ProfileField label="Phone" value={profile.phone ?? "—"} />
					<ProfileField
						label="Customer since"
						value={profile.customerSince ?? "No orders on file"}
					/>
					<StandingBriefing standing={profile.standing} />
				</div>
				{open && (
					<>
						<ProfileSection label="What they spend">
							<ProfileField label="Orders" value={String(profile.orderCount)} />
							<ProfileField
								label="Lifetime spend"
								value={
									profile.orderCount === 0
										? "—"
										: formatCurrency(profile.lifetimeSpend)
								}
							/>
							<ProfileField
								label="Average order"
								value={
									profile.averageOrderValue == null
										? "—"
										: formatCurrency(profile.averageOrderValue)
								}
							/>
							<ProfileField
								label="Last ordered"
								value={profile.lastOrdered ?? "—"}
							/>
							<ProfileField
								label="Most popular item"
								value={profile.mostPopularItem ?? "—"}
							/>
						</ProfileSection>

						<ProfileSection label="Loyalty & reputation">
							<ProfileField
								label="Subscription"
								value={formatShopifyStatus(profile.subscriberStatus) ?? "—"}
							/>
							<ProfileField
								label="Shopify standing"
								value={formatShopifyStatus(profile.rfmGroup) ?? "—"}
							/>
							<ProfileField
								label="Predicted spend"
								value={formatShopifyStatus(profile.predictedSpend) ?? "—"}
							/>
							<ProfileField
								label="Cancelled orders"
								value={String(profile.cancelledOrderCount)}
							/>
							<ProfileField
								label="Refund rate"
								value={
									profile.refundRate == null
										? "—"
										: profile.refundRate === 0
											? "None"
											: `${Math.round(profile.refundRate * 100)}% of spend${
													profile.refundedOrderCount > 0
														? ` · ${profile.refundedOrderCount} orders`
														: ""
												}`
								}
							/>
							<ProfileField
								label="High-risk orders"
								value={
									profile.highRiskOrderCount === 0
										? "None"
										: String(profile.highRiskOrderCount)
								}
							/>
							{profile.shopifyNote && (
								<ProfileField
									label="Shopify note"
									value={profile.shopifyNote}
								/>
							)}
						</ProfileSection>

						<ProfileSection label="What we've sent them">
							<ProfileField
								label="Tickets"
								value={String(profile.ticketCount)}
							/>
							<ProfileField
								label="Replacements sent"
								value={String(profile.replacementsSent)}
							/>
							<ProfileField
								label="Refunds sent"
								value={formatCurrency(profile.refundsSent)}
							/>
						</ProfileSection>

						<ProfileSection label="Tags" last>
							{profile.tags.length === 0 ? (
								<p className="text-sm text-zinc-400">No tags on file.</p>
							) : (
								<div className="flex flex-wrap gap-1.5">
									{profile.tags.map((tag) => (
										<span
											key={tag}
											className="rounded-md border border-zinc-200 px-2 py-0.5 text-xs text-zinc-600">
											{tag}
										</span>
									))}
								</div>
							)}
						</ProfileSection>
					</>
				)}
				<button
					type="button"
					onClick={() => setOpen((current) => !current)}
					aria-expanded={open}
					className="flex w-full items-center justify-center gap-1.5 border-t border-zinc-100 px-4 py-3 text-[13px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-black">
					{open ? "Show less" : "Show more"}
					<ChevronDownIcon
						className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform ${
							open ? "rotate-180" : ""
						}`}
					/>
				</button>
			</div>
		</div>
	);
}

function ProfileSection({
	label,
	children,
	last = false,
}: {
	label: string;
	children: ReactNode;
	last?: boolean;
}) {
	return (
		<div className={`space-y-3 p-4 ${last ? "" : "border-b border-zinc-100"}`}>
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{label}
			</p>
			{children}
		</div>
	);
}

function ProfileField({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{label}
			</p>
			<p className="mt-0.5 break-words text-sm text-zinc-700">{value}</p>
		</div>
	);
}

const STANDING_TONE_CLASS: Record<CustomerStandingTone, string> = {
	good: "border-emerald-200 bg-emerald-50 text-emerald-800",
	neutral: "border-zinc-200 bg-zinc-50 text-zinc-700",
	caution: "border-amber-200 bg-amber-50 text-amber-800",
	alert: "border-red-200 bg-red-50 text-red-700",
};

function StandingBriefing({
	standing,
}: {
	standing: CustomerProfile["standing"];
}) {
	return (
		<div>
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				Standing
			</p>
			<div className="mt-1.5">
				<span
					className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${STANDING_TONE_CLASS[standing.tone]}`}>
					{standing.label}
				</span>
				<p className="mt-1.5 text-sm text-zinc-600">{standing.summary}</p>
			</div>
		</div>
	);
}
