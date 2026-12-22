"use client";

import { useMemo, useState, useTransition } from "react";
import {
	parseStoreCatalog,
	type StoreCatalog,
} from "@/app/create-order/catalog";
import {
	createOrderLink,
	type OrderLinkDraft,
} from "@/app/create-order/create-order-link";
import { calculateOrderTotals, formatMoney } from "@/app/create-order/pricing";

export function PanelCreateOrder({
	catalog,
	customerName,
	customerEmail,
	shippingAddress,
}: {
	catalog: StoreCatalog | unknown;
	customerName: string | null;
	customerEmail: string;
	shippingAddress: {
		address1?: string | null;
		city?: string | null;
		provinceCode?: string | null;
		zip?: string | null;
	} | null;
}) {
	const parsed = parseStoreCatalog(catalog);
	const [open, setOpen] = useState(false);
	const [email, setEmail] = useState(customerEmail);
	const [quantities, setQuantities] = useState<Record<string, number>>({});
	const [stockUp, setStockUp] = useState(false);
	const [url, setUrl] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);
	const [isPending, startTransition] = useTransition();

	const lines = useMemo(
		() =>
			parsed.products
				.filter((product) => (quantities[product.id] ?? 0) > 0)
				.map((product) => ({
					kind: product.kind,
					price: product.price,
					quantity: quantities[product.id] ?? 0,
				})),
		[parsed.products, quantities],
	);
	const totals = calculateOrderTotals(lines, stockUp, parsed.stockUpTiers);

	function createLink() {
		if (!email.trim()) {
			setMessage("Enter the customer email before creating the link.");
			return;
		}
		if (totals.bottleCount + totals.pumpCount <= 0) {
			setMessage("Add at least one product.");
			return;
		}
		const draft: OrderLinkDraft = {
			items: parsed.products
				.filter((product) => (quantities[product.id] ?? 0) > 0)
				.map((product) => ({
					id: product.id,
					handle: product.handle,
					name: product.name,
					quantity: quantities[product.id] ?? 0,
					unitPrice: product.price,
					kind: product.kind,
					shopifyHandle: product.shopifyHandle,
				})),
			stockUp,
			firstShipDate: null,
			bottleCount: totals.bottleCount,
			discountPercent: totals.discountPercent,
			bottlesSubtotal: totals.bottlesSubtotal,
			discountAmount: totals.discountAmount,
			pumpTotal: totals.pumpTotal,
			total: totals.total,
			customerEmail: email.trim(),
			customerName,
			shippingAddress,
		};
		startTransition(async () => {
			const result = await createOrderLink(draft);
			setMessage(result.message);
			setUrl(result.url);
		});
	}

	return (
		<div className="mb-4 rounded-xl border border-zinc-200 bg-surface px-3 py-3">
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				Paid new order
			</p>
			<p className="mt-1 text-[12px] leading-4 text-zinc-500">
				Creates a checkout link for this customer. This is not a free
				replacement.
			</p>
			{!open ? (
				<button
					type="button"
					onClick={() => setOpen(true)}
					className="mt-3 rounded-md bg-zinc-900 px-3 py-1.5 text-[13px] font-medium text-white">
					Create new order
				</button>
			) : parsed.products.length === 0 ? (
				<p className="mt-3 text-[12px] leading-4 text-zinc-500">
					This store does not have a catalog yet. Add products on the
					workspace before creating an order link.
				</p>
			) : (
				<div className="mt-3 space-y-2">
					<label className="block text-[12px] text-zinc-500">
						Customer email
						<input
							value={email}
							onChange={(event) => setEmail(event.target.value)}
							className="mt-1 w-full rounded-md border border-zinc-200 px-2 py-1.5 text-[13px] text-foreground"
						/>
					</label>
					{customerName ? (
						<p className="text-[12px] text-zinc-500">{customerName}</p>
					) : null}
					{shippingAddress?.address1 ? (
						<p className="text-[12px] text-zinc-500">
							{shippingAddress.address1}
							{shippingAddress.city ? `, ${shippingAddress.city}` : ""}
						</p>
					) : null}
					<ul className="space-y-1">
						{parsed.products.map((product) => (
							<li
								key={product.id}
								className="flex items-center justify-between gap-2 text-[13px]">
								<span className="truncate">{product.name}</span>
								<input
									type="number"
									min={0}
									value={quantities[product.id] ?? 0}
									onChange={(event) =>
										setQuantities((current) => ({
											...current,
											[product.id]: Math.max(
												0,
												Number(event.target.value) || 0,
											),
										}))
									}
									className="w-14 rounded-md border border-zinc-200 px-1 py-1 text-right"
								/>
							</li>
						))}
					</ul>
					<label className="flex items-center gap-2 text-[12px] text-zinc-600">
						<input
							type="checkbox"
							checked={stockUp}
							onChange={(event) => setStockUp(event.target.checked)}
						/>
						Stock Up
					</label>
					<p className="text-[12px] text-zinc-500">
						Total {formatMoney(totals.total)}
					</p>
					<button
						type="button"
						disabled={isPending}
						onClick={createLink}
						className="rounded-md bg-zinc-900 px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-60">
						Create order link
					</button>
					{message ? (
						<p className="text-[12px] text-zinc-600">{message}</p>
					) : null}
					{url ? (
						<div className="space-y-2">
							<p className="break-all text-[12px] text-foreground">{url}</p>
							<div className="flex gap-2">
								<button
									type="button"
									className="rounded-md border border-zinc-200 px-2 py-1 text-[12px]"
									onClick={async () => {
										await navigator.clipboard.writeText(url);
										setCopied(true);
									}}>
									{copied ? "Copied" : "Copy"}
								</button>
								<button
									type="button"
									className="rounded-md border border-zinc-200 px-2 py-1 text-[12px]"
									onClick={() => {
										window.dispatchEvent(
											new CustomEvent("puffin:insert-reply", {
												detail: url,
											}),
										);
									}}>
									Insert into reply
								</button>
							</div>
						</div>
					) : null}
				</div>
			)}
		</div>
	);
}
