"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "../_shared/cn";
import { formatCurrency, formatShopifyStatus, formatShortDate } from "../_shared/format";
import { CheckIcon, ExternalLinkIcon, TagIcon, TruckIcon, WarningTriangleIcon } from "../_shared/icons";
import {
	fulfillmentBadgeClass,
	formatShippingDestination,
	isDamagedLineItem,
	lineItemOriginalTotal,
	lineItemTotal,
	lineItemUnitPrice,
	orderCardDiscountAmount,
	orderCardLineItems,
	orderCardTotal,
	orderDiscountLabel,
	orderTrackingEntries,
	originalShippingAmount,
	primaryFulfillment,
	shippingAmount as orderShippingAmount,
	type Order,
	type OrderLineItem,
	type OrderTrackingEntry,
} from "../_shared/shopify-order";
import { useShopifyOrder } from "./use-shopify-order";

type TheirOrderCardProps = {
	orderId: string | null;
	refreshKey?: string | null;
};

export function TheirOrderCard({ orderId, refreshKey }: TheirOrderCardProps) {
	const { order, adminUrl, isLoading, error } = useShopifyOrder(orderId, refreshKey);

	if (!orderId) {
		return (
			<Card>
				<p className="flex items-center gap-2 text-sm text-zinc-500">
					<WarningTriangleIcon className="h-3.5 w-3.5 text-red-400" />
					No matching order found for this customer.
				</p>
			</Card>
		);
	}

	if (isLoading) {
		return <Card><OrderCardSkeleton /></Card>;
	}

	if (!order) {
		return (
			<Card>
				<p className="flex items-center gap-2 text-sm text-zinc-500">
					<WarningTriangleIcon className="h-3.5 w-3.5 text-red-400" />
					{error ?? "No matching order found for this customer."}
				</p>
			</Card>
		);
	}

	return (
		<Card>
			<OrderCardBody order={order} adminUrl={adminUrl} />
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

function OrderCardBody({
	order,
	adminUrl,
}: {
	order: Order;
	adminUrl: string | null;
}) {
	const lineItems = useMemo(() => orderCardLineItems(order), [order]);
	const [selected, setSelected] = useState<Set<number>>(
		() => new Set(lineItems.map((_, index) => index)),
	);

	useEffect(() => {
		setSelected(new Set(lineItems.map((_, index) => index)));
	}, [order.id, lineItems.length]);

	const allSelected = lineItems.length > 0 && selected.size === lineItems.length;
	const destination = formatShippingDestination(order.shippingAddress);
	const fulfillmentStatus = order.displayFulfillmentStatus;
	const currency =
		order.currentTotalPriceSet?.shopMoney.currencyCode ??
		order.totalPriceSet?.shopMoney.currencyCode ??
		order.currencyCode ??
		"USD";
	const shippingTitle = order.shippingLine?.title?.trim() || null;
	const shippingCost = orderShippingAmount(order);
	const originalShippingCost = originalShippingAmount(order);
	const shippingWasDiscounted =
		originalShippingCost != null &&
		shippingCost != null &&
		originalShippingCost - shippingCost > 0.009;
	const discountAmount = orderCardDiscountAmount(order);
	const discountLabel =
		discountAmount != null ? (orderDiscountLabel(order) ?? "Discount") : null;
	const total = orderCardTotal(order);
	const trackingEntries = orderTrackingEntries(order);
	const deliveryLabel =
		trackingEntries.length === 0
			? formatDeliveryLabel(primaryFulfillment(order))
			: null;

	function toggleItem(index: number) {
		setSelected((current) => {
			const next = new Set(current);
			if (next.has(index)) next.delete(index);
			else next.add(index);
			return next;
		});
	}

	function toggleAll() {
		setSelected(
			allSelected ? new Set() : new Set(lineItems.map((_, index) => index)),
		);
	}

	return (
		<div>
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<div className="flex items-center gap-1.5">
						<span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
						<p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
							Their order
						</p>
					</div>
					<p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-foreground">
						{/* eslint-disable-next-line @next/next/no-img-element */}
						<img
							src="/shopify-svg.svg"
							alt=""
							className="h-3.5 w-3.5 shrink-0"
						/>
						{order.name}
					</p>
					{destination && (
						<p className="mt-0.5 text-[13px] text-zinc-500">{destination}</p>
					)}
				</div>
				<div className="flex shrink-0 flex-col items-end gap-1.5">
					{fulfillmentStatus && (
						<span
							className={cn(
								"rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
								fulfillmentBadgeClass(fulfillmentStatus),
							)}>
							{fulfillmentStatus.replace(/_/g, " ")}
						</span>
					)}
					<div className="flex items-center gap-2 text-[12px]">
						{lineItems.length > 0 && (
							<button
								type="button"
								onClick={toggleAll}
								className="text-zinc-500 transition-colors hover:text-foreground">
								{allSelected ? "Deselect all" : "Select all"}
							</button>
						)}
						{adminUrl && (
							<a
								href={adminUrl}
								target="_blank"
								rel="noreferrer"
								className="inline-flex items-center gap-0.5 text-zinc-500 transition-colors hover:text-foreground">
								View
								<ExternalLinkIcon className="h-3 w-3" />
							</a>
						)}
					</div>
				</div>
			</div>

			<div className="mt-3 border-t border-zinc-100" />

			{lineItems.length === 0 ? (
				<p className="mt-3 text-sm text-zinc-400">No line items on file.</p>
			) : (
				<ul className="mt-3 space-y-3">
					{lineItems.map((item, index) => (
						<LineItemRow
							key={item.id ?? `${item.name}-${index}`}
							item={item}
							checked={selected.has(index)}
							currency={currency}
							onToggle={() => toggleItem(index)}
						/>
					))}
				</ul>
			)}

			{shippingTitle && (
				<div className="mt-3 flex items-center justify-between gap-3">
					<div className="flex min-w-0 items-center gap-2 text-[13px] text-zinc-600">
						<TruckIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
						<span className="truncate">Shipping · {shippingTitle}</span>
					</div>
					<span className="shrink-0 text-right">
						{shippingWasDiscounted && (
							<span className="mr-1.5 text-[12px] text-zinc-400 line-through">
								{formatCurrency(originalShippingCost ?? 0, currency)}
							</span>
						)}
						<span className="text-[13px] font-medium text-foreground">
							{shippingCost == null ? "—" : formatCurrency(shippingCost, currency)}
						</span>
					</span>
				</div>
			)}

			{discountLabel && (
				<div className="mt-3 flex items-center justify-between gap-3">
					<div className="flex min-w-0 items-center gap-2 text-[13px] text-zinc-600">
						<TagIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
						<span className="truncate">Discount · {discountLabel}</span>
					</div>
					<span className="shrink-0 text-[13px] font-medium text-emerald-700">
						{discountAmount == null
							? "Applied"
							: `−${formatCurrency(discountAmount, currency)}`}
					</span>
				</div>
			)}

			<div className="mt-3 border-t border-zinc-100" />

			<div className="mt-3 flex items-baseline justify-between gap-3">
				<p className="text-[13px] font-bold tracking-wide text-foreground">
					TOTAL
				</p>
				<p className="text-base font-bold text-foreground">
					{total == null ? "—" : formatCurrency(total, currency)}
				</p>
			</div>

			{trackingEntries.length > 0 ? (
				<div className="mt-3 space-y-1.5">
					{trackingEntries.map((entry, index) => (
						<TrackingLine
							key={`${entry.number ?? entry.company ?? "tracking"}-${index}`}
							entry={entry}
							deliveryLabel={formatDeliveryLabel(entry.fulfillment)}
						/>
					))}
				</div>
			) : (
				deliveryLabel && (
					<div className="mt-3 flex justify-end">
						<p className="shrink-0 text-[12px] text-zinc-500">{deliveryLabel}</p>
					</div>
				)
			)}
		</div>
	);
}

function LineItemRow({
	item,
	checked,
	currency,
	onToggle,
}: {
	item: OrderLineItem;
	checked: boolean;
	currency: string;
	onToggle: () => void;
}) {
	const name = item.name?.trim() || item.title?.trim() || "Untitled item";
	const unitPrice = lineItemUnitPrice(item);
	const total = lineItemTotal(item);
	const originalTotal = lineItemOriginalTotal(item);
	const hasDiscount =
		originalTotal != null &&
		total != null &&
		originalTotal - total > 0.009;
	const damaged = isDamagedLineItem(item);

	return (
		<li className="flex items-start gap-2.5">
			<OrderCheckbox checked={checked} onChange={onToggle} label={name} />
			{item.image?.url ? (
				// eslint-disable-next-line @next/next/no-img-element
				<img
					src={item.image.url}
					alt=""
					className="h-10 w-10 shrink-0 rounded-lg object-cover"
				/>
			) : (
				<div className="h-10 w-10 shrink-0 rounded-lg bg-zinc-100" />
			)}
			<div className="min-w-0 flex-1">
				<p className="text-[13px] leading-snug text-foreground">
					<span className="text-zinc-500">{item.quantity}× </span>
					{name}
				</p>
				{damaged && (
					<span className="mt-1 inline-flex rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-red-600">
						Damaged in transit
					</span>
				)}
			</div>
			<div className="shrink-0 text-right">
				<p className="text-[12px] text-zinc-500">
					{unitPrice == null ? "—" : formatCurrency(unitPrice, currency)}
				</p>
				{hasDiscount && originalTotal != null && (
					<p className="text-[12px] text-zinc-400 line-through">
						{formatCurrency(originalTotal, currency)}
					</p>
				)}
				<p className="text-[13px] font-semibold text-foreground">
					{total == null ? "—" : formatCurrency(total, currency)}
				</p>
			</div>
		</li>
	);
}

function OrderCheckbox({
	checked,
	onChange,
	label,
}: {
	checked: boolean;
	onChange: () => void;
	label: string;
}) {
	return (
		<button
			type="button"
			role="checkbox"
			aria-checked={checked}
			aria-label={label}
			onClick={onChange}
			className={cn(
				"mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] transition-colors",
				checked
					? "bg-zinc-900 text-white"
					: "border border-zinc-300 bg-surface",
			)}>
			{checked && <CheckIcon className="h-3 w-3" />}
		</button>
	);
}

function TrackingLine({
	entry,
	deliveryLabel,
}: {
	entry: OrderTrackingEntry;
	deliveryLabel: string | null;
}) {
	return (
		<div className="flex items-center justify-between gap-3">
			<div className="flex min-w-0 items-center gap-2">
				{entry.company && (
					<span className="shrink-0 rounded-full bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
						{entry.company}
					</span>
				)}
				{entry.number &&
					(entry.url ? (
						<a
							href={entry.url}
							target="_blank"
							rel="noreferrer"
							className="truncate font-mono text-[11px] text-zinc-500 hover:text-zinc-800">
							{entry.number}
						</a>
					) : (
						<span className="truncate font-mono text-[11px] text-zinc-500">
							{entry.number}
						</span>
					))}
			</div>
			{deliveryLabel && (
				<p className="shrink-0 text-[12px] text-zinc-500">{deliveryLabel}</p>
			)}
		</div>
	);
}

function formatDeliveryLabel(
	fulfillment: ReturnType<typeof primaryFulfillment>,
): string | null {
	if (!fulfillment) return null;
	if (fulfillment.deliveredAt) {
		return `Delivered · ${formatShortDate(fulfillment.deliveredAt)}`;
	}
	const status = fulfillment.displayStatus?.toUpperCase();
	if (status === "DELIVERED") return "Delivered";
	return formatShopifyStatus(fulfillment.displayStatus);
}

function OrderCardSkeleton() {
	return (
		<div className="animate-pulse">
			<div className="flex items-start justify-between">
				<div>
					<div className="h-3 w-24 rounded bg-zinc-100" />
					<div className="mt-2 h-4 w-20 rounded bg-zinc-100" />
					<div className="mt-1.5 h-3 w-28 rounded bg-zinc-100" />
				</div>
				<div className="h-5 w-16 rounded-full bg-zinc-100" />
			</div>
			<div className="mt-4 space-y-3">
				<div className="h-10 rounded-lg bg-zinc-100" />
				<div className="h-10 rounded-lg bg-zinc-100" />
			</div>
			<div className="mt-4 h-4 w-full rounded bg-zinc-100" />
		</div>
	);
}
