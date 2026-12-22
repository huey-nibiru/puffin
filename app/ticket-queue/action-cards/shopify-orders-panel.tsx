"use client";

import { cn } from "../_shared/cn";
import {
	formatCurrency,
	formatShopifyStatus,
	formatShortDate,
} from "../_shared/format";
import { ExternalLinkIcon } from "../_shared/icons";
import { PanelCreateOrder } from "./panel-create-order";
import type { StoreCatalog } from "@/app/create-order/catalog";

export type ShopifyOrderListItem = {
	id: string;
	name: string;
	createdAt: string;
	total?: number;
	totalLabel?: string | null;
	fulfillmentStatus: string | null;
	cancelled?: boolean;
	isCurrent?: boolean;
	adminUrl: string | null;
};

type ShopifyOrdersPanelProps = {
	orders: ShopifyOrderListItem[];
	customerName: string | null;
	customerEmail: string;
	catalog?: StoreCatalog | unknown;
	shippingAddress?: {
		address1?: string | null;
		city?: string | null;
		provinceCode?: string | null;
		zip?: string | null;
	} | null;
};

export function ShopifyOrdersPanel({
	orders,
	customerName,
	customerEmail,
	catalog,
	shippingAddress = null,
}: ShopifyOrdersPanelProps) {
	return (
		<div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
			<PanelCreateOrder
				catalog={catalog}
				customerName={customerName}
				customerEmail={customerEmail}
				shippingAddress={shippingAddress}
			/>
			<div className="flex items-start justify-between gap-2">
				<div className="min-w-0">
					<h2 className="truncate text-base font-semibold tracking-tight text-foreground">
						Shopify Orders
					</h2>
					<p className="mt-1 truncate text-[13px] text-zinc-500">
						{(customerName ?? customerEmail) || "No customer"}
					</p>
				</div>
				<span className="shrink-0 rounded-md border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-500">
					{orders.length === 1 ? "1 order" : `${orders.length} orders`}
				</span>
			</div>

			{orders.length === 0 ? (
				<p className="mt-8 text-center text-sm text-zinc-400">
					No Shopify orders found for this customer.
				</p>
			) : (
				<ul className="mt-4 space-y-2">
					{orders.map((order) => (
						<OrderListItem key={order.id} order={order} />
					))}
				</ul>
			)}
		</div>
	);
}

function OrderListItem({ order }: { order: ShopifyOrderListItem }) {
	const status =
		formatShopifyStatus(order.fulfillmentStatus) ??
		(order.cancelled ? "Cancelled" : "Unfulfilled");
	const totalLabel =
		order.totalLabel ??
		(order.total != null ? formatCurrency(order.total) : null);
	const content = (
		<>
			<div className="flex items-start justify-between gap-2">
				<div className="min-w-0">
					<div className="flex min-w-0 items-center gap-1.5">
						<p className="truncate text-[13px] font-semibold text-foreground">
							{order.name}
						</p>
						{order.isCurrent && (
							<span className="shrink-0 rounded bg-emerald-100 px-1.5 py-px text-[9px] font-semibold tracking-wide text-emerald-800 uppercase">
								Current
							</span>
						)}
						{order.adminUrl && (
							<ExternalLinkIcon className="h-3 w-3 shrink-0 text-zinc-400" />
						)}
					</div>
					<p className="mt-0.5 text-[12px] text-zinc-500">
						{formatShortDate(order.createdAt)}
					</p>
				</div>
				{totalLabel && (
					<p className="shrink-0 text-[13px] font-medium text-foreground">
						{totalLabel}
					</p>
				)}
			</div>
			<div className="mt-2 flex items-center gap-2">
				<span
					className={cn(
						"h-2 w-2 shrink-0 rounded-full",
						orderDotClass(order),
					)}
				/>
				<span className="text-[12px] text-zinc-500">{status}</span>
			</div>
		</>
	);

	const className =
		"block rounded-xl border border-zinc-200 bg-surface px-3 py-3 transition-colors";

	if (order.adminUrl) {
		return (
			<li>
				<a
					href={order.adminUrl}
					target="_blank"
					rel="noreferrer"
					title="Open order in Shopify"
					className={cn(className, "hover:border-zinc-300 hover:bg-surface-muted")}>
					{content}
				</a>
			</li>
		);
	}

	return <li className={className}>{content}</li>;
}

function orderDotClass(order: ShopifyOrderListItem): string {
	if (order.cancelled) return "bg-zinc-300";
	if (order.isCurrent) return "bg-emerald-500";
	const status = (order.fulfillmentStatus ?? "").toLowerCase();
	if (status === "fulfilled") return "bg-emerald-500";
	if (status === "partial" || status === "in_progress") return "bg-amber-400";
	return "bg-sky-400";
}
