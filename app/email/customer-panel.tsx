import Link from "next/link";
import { formatShortDate } from "@/app/ticket-queue/_shared/format";
import type { CustomerPanel } from "./types";

export function CustomerPanelView({
	customer,
	className,
}: {
	customer: CustomerPanel;
	className?: string;
}) {
	return (
		<aside className={`flex min-h-0 flex-col ${className ?? ""}`}>
			<div className="border-b border-zinc-200 px-4 py-3">
				<p className="text-[11px] font-medium tracking-wide text-zinc-400 uppercase">
					Customer
				</p>
				{customer.name ? (
					<Link
						href={customer.storeHref}
						className="mt-1 block truncate text-sm font-semibold text-foreground hover:underline">
						{customer.name}
					</Link>
				) : (
					<p className="mt-1 text-sm font-semibold text-foreground">Store customer</p>
				)}
				<p className="truncate text-[12px] text-zinc-500">{customer.email}</p>
				{customer.phone && (
					<p className="mt-1 text-[12px] text-zinc-500">{customer.phone}</p>
				)}
				<Link
					href={customer.storeHref}
					className="mt-2 inline-block text-[12px] font-medium text-accent hover:underline">
					View in Store
				</Link>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
				{customer.error && (
					<p className="mb-2 text-[12px] text-zinc-500">{customer.error}</p>
				)}
				<p className="text-[11px] font-medium tracking-wide text-zinc-400 uppercase">
					Recent orders
				</p>
				{customer.orders.length === 0 ? (
					<p className="mt-2 text-[13px] text-zinc-500">No recent orders.</p>
				) : (
					<ul className="mt-2 space-y-2">
						{customer.orders.map((order) => (
							<li key={order.id} className="text-[13px]">
								<div className="flex items-baseline justify-between gap-2">
									{order.href ? (
										<a
											href={order.href}
											target="_blank"
											rel="noreferrer"
											title="Open order in Shopify"
											className="min-w-0 truncate font-medium text-foreground hover:underline">
											{order.name}
										</a>
									) : (
										<span className="min-w-0 truncate font-medium text-foreground">
											{order.name}
										</span>
									)}
									{order.totalLabel && (
										<span className="shrink-0 text-zinc-500">{order.totalLabel}</span>
									)}
								</div>
								<p className="text-[12px] text-zinc-400">
									{formatShortDate(order.createdAt)}
									{order.fulfillment ? ` · ${order.fulfillment}` : ""}
								</p>
							</li>
						))}
					</ul>
				)}
			</div>
		</aside>
	);
}
