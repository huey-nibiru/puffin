"use client";

import type { ReactNode } from "react";
import { Ban, Check, CircleHelp, PackagePlus, Receipt, TriangleAlert } from "lucide-react";
import { cn } from "../_shared/cn";
import { formatCurrency, formatShopifyStatus, formatShortDate } from "../_shared/format";
import { ExternalLinkIcon } from "../_shared/icons";
import { parseMoneyAmount, type Order } from "../_shared/shopify-order";
import type { TicketOrderResolution } from "../_shared/queue-types";
import { useShopifyOrder } from "./use-shopify-order";

type OrderStatusCardProps = {
	orderId: string | null;
	resolutions: TicketOrderResolution[];
	refreshKey?: string | null;
};

export function OrderStatusCard({
	orderId,
	resolutions,
	refreshKey,
}: OrderStatusCardProps) {
	const { order, adminUrl, isLoading, error } = useShopifyOrder(
		orderId,
		refreshKey,
		{ fresh: true },
	);

	if (!orderId) {
		return (
			<Card>
				<p className="text-sm font-semibold text-foreground">Order status</p>
				<p className="mt-2 flex items-center gap-2 text-sm text-zinc-500">
					<TriangleAlert className="h-3.5 w-3.5 text-red-400" />
					No matching order found for this ticket.
				</p>
			</Card>
		);
	}

	if (isLoading) {
		return (
			<Card>
				<p className="text-sm font-semibold text-foreground">Order status</p>
				<div className="mt-3 space-y-2">
					<div className="h-8 animate-pulse rounded-lg bg-zinc-100" />
					<div className="h-8 animate-pulse rounded-lg bg-zinc-100" />
					<div className="h-8 animate-pulse rounded-lg bg-zinc-100" />
				</div>
			</Card>
		);
	}

	if (!order) {
		return (
			<Card>
				<p className="text-sm font-semibold text-foreground">Order status</p>
				<p className="mt-2 flex items-center gap-2 text-sm text-zinc-500">
					<TriangleAlert className="h-3.5 w-3.5 text-red-400" />
					{error ?? "This Shopify order could not be loaded."}
				</p>
			</Card>
		);
	}

	return (
		<Card>
			<Header order={order} adminUrl={adminUrl} resolutions={resolutions} />
			<div className="mt-3 space-y-2">
				<RefundRow order={order} resolutions={resolutions} />
				<ReplacementRow resolutions={resolutions} />
				<CancelRow order={order} resolutions={resolutions} />
			</div>
			<TicketActions resolutions={resolutions} />
		</Card>
	);
}

function Card({ children }: { children: ReactNode }) {
	return (
		<div className="w-full max-w-[360px] rounded-2xl border border-zinc-200 bg-surface p-4 [font-family:Inter,system-ui,sans-serif]">
			{children}
		</div>
	);
}

function Header({
	order,
	adminUrl,
	resolutions,
}: {
	order: Order;
	adminUrl: string | null;
	resolutions: TicketOrderResolution[];
}) {
	const headline = orderHeadline(order, resolutions);
	const name = (
		<span className="truncate font-mono text-[13px] font-medium text-zinc-700">
			{order.name}
		</span>
	);

	return (
		<div className="flex items-start justify-between gap-2">
			<div className="min-w-0">
				<p className="text-sm font-semibold text-foreground">Order status</p>
				<div className="mt-0.5 flex min-w-0 items-center gap-1">
					{adminUrl ? (
						<a
							href={adminUrl}
							target="_blank"
							rel="noreferrer"
							className="flex min-w-0 items-center gap-1 text-zinc-700 hover:text-foreground"
						>
							{name}
							<ExternalLinkIcon className="h-3 w-3 shrink-0 text-zinc-400" />
						</a>
					) : (
						name
					)}
				</div>
			</div>
			<span
				className={cn(
					"shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium",
					headline.className,
				)}
			>
				{headline.label}
			</span>
		</div>
	);
}

function RefundRow({
	order,
	resolutions,
}: {
	order: Order;
	resolutions: TicketOrderResolution[];
}) {
	const financial = (order.financialStatus ?? "").toLowerCase();
	const refundedAmount = parseMoneyAmount(order.refundedAmount);
	const refunds = order.refunds
		.slice()
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	const lastRefund = refunds[0];
	const pendingAmount = refunds.reduce((sum, refund) => {
		const pending = refund.pendingAmount ?? 0;
		return sum + (pending > 0 ? pending : 0);
	}, 0);
	const lastPending = refunds.find((refund) => (refund.pendingAmount ?? 0) > 0);
	const ticketRefund = resolutions.find(
		(row) => row.type === "issue_refund" && row.status === "done",
	);
	const isRefunded =
		financial === "refunded" ||
		financial === "partially_refunded" ||
		financial === "voided" ||
		(refundedAmount != null && refundedAmount > 0);
	const isPending = !isRefunded && pendingAmount > 0;

	const amountLabel =
		refundedAmount != null && refundedAmount > 0
			? formatCurrency(refundedAmount, order.currencyCode)
			: ticketRefund?.amount;
	const statusLabel = isRefunded
		? financial === "partially_refunded"
			? "Partially refunded"
			: financial === "voided"
				? "Voided"
				: "Refunded"
		: isPending
			? "Pending"
			: "Not refunded";
	const detail = isRefunded
		? [
				amountLabel,
				lastRefund ? formatShortDate(lastRefund.createdAt) : null,
				pendingAmount > 0
					? `${formatCurrency(pendingAmount, order.currencyCode)} still processing`
					: null,
			]
				.filter(Boolean)
				.join(" · ")
		: isPending
			? [
					formatCurrency(pendingAmount, order.currencyCode),
					lastPending ? formatShortDate(lastPending.createdAt) : null,
					"Shopify is still processing this refund.",
				]
					.filter(Boolean)
					.join(" · ")
			: "Shopify shows no refund on this order.";

	return (
		<StatusRow
			icon={<Receipt className="h-3.5 w-3.5" />}
			label="Refund"
			verified={isRefunded}
			status={statusLabel}
			detail={detail}
		/>
	);
}

function ReplacementRow({
	resolutions,
}: {
	resolutions: TicketOrderResolution[];
}) {
	const replacement = resolutions.find(
		(row) => row.type === "issue_replacement" && row.status === "done",
	);
	const failed = resolutions.find(
		(row) => row.type === "issue_replacement" && row.status === "failed",
	);
	const verified = Boolean(replacement);

	return (
		<StatusRow
			icon={<PackagePlus className="h-3.5 w-3.5" />}
			label="Replacement"
			verified={verified}
			status={verified ? "Replaced" : "Not replaced"}
			detail={
				replacement ? (
					replacement.replacementAdminUrl && replacement.replacementOrderName ? (
						<a
							href={replacement.replacementAdminUrl}
							target="_blank"
							rel="noreferrer"
							className="inline-flex items-center gap-1 text-zinc-600 hover:text-foreground"
						>
							{replacement.replacementOrderName}
							<ExternalLinkIcon className="h-3 w-3 text-zinc-400" />
						</a>
					) : (
						replacement.summary
					)
				) : failed ? (
					failed.failureReason ?? "Replacement from this ticket failed."
				) : (
					"No replacement order from this ticket."
				)
			}
		/>
	);
}

function CancelRow({
	order,
	resolutions,
}: {
	order: Order;
	resolutions: TicketOrderResolution[];
}) {
	const cancelled = Boolean(order.cancelledAt);
	const ticketCancel = resolutions.find(
		(row) => row.type === "cancel_order" && row.status === "done",
	);
	const detail = cancelled
		? [
				order.cancelledAt ? formatShortDate(order.cancelledAt) : null,
				ticketCancel ? "Cancelled from this ticket" : "Cancelled in Shopify",
			]
				.filter(Boolean)
				.join(" · ")
		: "Shopify shows this order as active.";

	return (
		<StatusRow
			icon={<Ban className="h-3.5 w-3.5" />}
			label="Cancel"
			verified={cancelled}
			status={cancelled ? "Cancelled" : "Not cancelled"}
			detail={detail}
		/>
	);
}

function StatusRow({
	icon,
	label,
	verified,
	status,
	detail,
}: {
	icon: ReactNode;
	label: string;
	verified: boolean;
	status: string;
	detail: ReactNode;
}) {
	return (
		<div className="flex items-start gap-2.5 rounded-xl border border-zinc-100 bg-zinc-50/80 px-2.5 py-2">
			<div
				className={cn(
					"mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md",
					verified ? "bg-emerald-50 text-emerald-600" : "bg-surface text-zinc-400",
				)}
			>
				{icon}
			</div>
			<div className="min-w-0 flex-1">
				<div className="flex items-center justify-between gap-2">
					<p className="text-[12px] font-medium text-zinc-800">{label}</p>
					<span
						className={cn(
							"inline-flex items-center gap-1 text-[11px] font-medium",
							verified ? "text-emerald-700" : "text-zinc-500",
						)}
					>
						{verified ? (
							<Check className="h-3 w-3" />
						) : (
							<CircleHelp className="h-3 w-3" />
						)}
						{status}
					</span>
				</div>
				<p className="mt-0.5 text-[12px] leading-snug text-zinc-500">{detail}</p>
			</div>
		</div>
	);
}

function TicketActions({ resolutions }: { resolutions: TicketOrderResolution[] }) {
	if (resolutions.length === 0) return null;

	return (
		<div className="mt-3 border-t border-zinc-100 pt-3">
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				From this ticket
			</p>
			<ul className="mt-1.5 space-y-1.5">
				{resolutions.map((row) => (
					<li key={row.id} className="flex items-start gap-2 text-[12px]">
						{row.status === "done" ? (
							<Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
						) : (
							<TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
						)}
						<div className="min-w-0">
							<p
								className={cn(
									"leading-snug",
									row.status === "done" ? "text-zinc-700" : "text-red-600",
								)}
							>
								{row.status === "failed"
									? row.failureReason ?? row.summary
									: row.summary}
							</p>
							{row.executedAt && (
								<p className="text-[11px] text-zinc-400">
									{formatShortDate(row.executedAt)}
								</p>
							)}
						</div>
					</li>
				))}
			</ul>
		</div>
	);
}

function orderHeadline(
	order: Order,
	resolutions: TicketOrderResolution[],
): { label: string; className: string } {
	if (order.cancelledAt) {
		return {
			label: "Cancelled",
			className: "border-zinc-200 bg-zinc-100 text-zinc-700",
		};
	}
	const financial = (order.financialStatus ?? "").toLowerCase();
	if (financial === "refunded" || financial === "voided") {
		return {
			label: financial === "voided" ? "Voided" : "Refunded",
			className: "border-emerald-200 bg-emerald-50 text-emerald-700",
		};
	}
	if (financial === "partially_refunded") {
		return {
			label: "Partially refunded",
			className: "border-amber-200 bg-amber-50 text-amber-800",
		};
	}
	if (resolutions.some((row) => row.type === "issue_replacement" && row.status === "done")) {
		return {
			label: "Replaced",
			className: "border-emerald-200 bg-emerald-50 text-emerald-700",
		};
	}
	return {
		label: formatShopifyStatus(order.financialStatus) ?? "Open",
		className: "border-zinc-200 bg-zinc-100 text-zinc-600",
	};
}
