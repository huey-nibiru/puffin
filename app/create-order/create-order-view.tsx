"use client";

import { useMemo, useState, useTransition } from "react";
import Image from "next/image";
import {
	PRODUCT_IMAGES,
	type StoreCatalog,
	type StoreCatalogProduct,
} from "./catalog";
import { createOrderLink, type OrderLinkDraft } from "./create-order-link";
import { calculateOrderTotals, formatMoney, sharedUnitPrice } from "./pricing";
import { MobileMenuButton } from "@/app/ticket-queue/shell/sidebar-client";

function todayIsoDate() {
	const now = new Date();
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${now.getFullYear()}-${month}-${day}`;
}

export function CreateOrderView({
	catalog,
	storeName,
}: {
	catalog: StoreCatalog;
	storeName: string;
}) {
	const [quantities, setQuantities] = useState<Record<string, number>>({});
	const [stockUp, setStockUp] = useState(false);
	const [firstShipDate, setFirstShipDate] = useState(todayIsoDate);
	const [status, setStatus] = useState<string | null>(null);
	const [orderUrl, setOrderUrl] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);
	const [isPending, startTransition] = useTransition();

	const flavors = catalog.products.filter((product) => product.kind === "flavor");
	const pumps = catalog.products.filter((product) => product.kind === "pump");
	const flavorPrice = sharedUnitPrice(flavors.map((product) => product.price));
	const pumpPrice = sharedUnitPrice(pumps.map((product) => product.price));
	const firstTier = [...catalog.stockUpTiers].sort((a, b) => a.bottles - b.bottles)[0];

	const lines = useMemo(
		() =>
			catalog.products
				.filter((product) => (quantities[product.id] ?? 0) > 0)
				.map((product) => ({
					kind: product.kind,
					price: product.price,
					quantity: quantities[product.id] ?? 0,
				})),
		[catalog.products, quantities],
	);
	const totals = calculateOrderTotals(lines, stockUp, catalog.stockUpTiers);
	const hasItems = totals.bottleCount + totals.pumpCount > 0;

	function setQuantity(productId: string, next: number) {
		setQuantities((current) => ({
			...current,
			[productId]: Math.max(0, next),
		}));
		setStatus(null);
		setOrderUrl(null);
	}

	function handleCreateLink() {
		if (!hasItems) return;

		const draft: OrderLinkDraft = {
			items: catalog.products.filter((product) => (quantities[product.id] ?? 0) > 0).map(
				(product) => ({
					id: product.id,
					handle: product.handle,
					name: product.name,
					quantity: quantities[product.id] ?? 0,
					unitPrice: product.price,
					kind: product.kind,
					shopifyHandle: product.shopifyHandle,
				}),
			),
			stockUp,
			firstShipDate: stockUp ? firstShipDate : null,
			bottleCount: totals.bottleCount,
			discountPercent: totals.discountPercent,
			bottlesSubtotal: totals.bottlesSubtotal,
			discountAmount: totals.discountAmount,
			pumpTotal: totals.pumpTotal,
			total: totals.total,
		};

		setStatus(null);
		setOrderUrl(null);
		setCopied(false);
		startTransition(async () => {
			try {
				const result = await createOrderLink(draft);
				setStatus(result.message);
				setOrderUrl(result.url);
			} catch (err) {
				setOrderUrl(null);
				setStatus(
					err instanceof Error
						? err.message
						: "Could not create the order link.",
				);
			}
		});
	}

	async function copyOrderUrl() {
		if (!orderUrl) return;
		try {
			await navigator.clipboard.writeText(orderUrl);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-canvas">
			<div className="border-b border-zinc-200/80 bg-canvas px-4 py-5 sm:px-10">
				<div className="flex items-start gap-2">
					<MobileMenuButton className="mt-0.5" />
					<div className="min-w-0">
						<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							Shopify draft
						</p>
						<h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
							Create order
						</h1>
						<p className="mt-1 max-w-xl text-sm text-zinc-500">
							Build a customer checkout from the {storeName} catalog. Stock Up
							ships every three months from the first ship date.
						</p>
					</div>
				</div>
			</div>

			<div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
				<div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 pb-24 sm:px-10 sm:pb-28">
					{catalog.products.length === 0 ? (
						<p className="text-sm text-zinc-500">
							This store does not have a catalog yet. Add products on the
							workspace before creating an order link.
						</p>
					) : null}
					{flavors.length > 0 ? (
						<>
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Products
								{flavorPrice != null ? ` · ${formatMoney(flavorPrice)} each` : ""}
							</p>
							<div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
								{flavors.map((product) => (
									<ProductCard
										key={product.id}
										product={product}
										quantity={quantities[product.id] ?? 0}
										onQuantityChange={(next) => setQuantity(product.id, next)}
									/>
								))}
							</div>
						</>
					) : null}

					{pumps.length > 0 ? (
						<>
							<p className="mt-10 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Add-on · not eligible for Stock Up
								{pumpPrice != null ? ` · ${formatMoney(pumpPrice)}` : ""}
							</p>
							<div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
								{pumps.map((product) => (
									<ProductCard
										key={product.id}
										product={product}
										quantity={quantities[product.id] ?? 0}
										onQuantityChange={(next) => setQuantity(product.id, next)}
										badge="No bundle discount"
									/>
								))}
							</div>
						</>
					) : null}
				</div>

				<aside className="w-full shrink-0 overflow-y-auto border-t border-zinc-200 bg-surface lg:h-full lg:w-[360px] lg:border-l lg:border-t-0">
					<div className="space-y-6 px-6 py-6">
						<div>
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Stock Up
							</p>
							<button
								type="button"
								onClick={() => {
									setStockUp((on) => !on);
									setStatus(null);
									setOrderUrl(null);
								}}
								className={`mt-2 flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
									stockUp
										? "border-accent bg-accent-soft"
										: "border-zinc-200 bg-zinc-50 hover:bg-zinc-100"
								}`}>
								<div>
									<p className="text-sm font-semibold text-foreground">
										Auto-ship every 3 months
									</p>
									<p className="mt-0.5 text-[12px] text-zinc-600">
										Discount applies to bottles only — the pump is excluded.
									</p>
								</div>
								<span
									className={`ml-3 h-6 w-10 shrink-0 rounded-full p-0.5 transition-colors ${
										stockUp ? "bg-black" : "bg-zinc-300"
									}`}>
									<span
										className={`block h-5 w-5 rounded-full bg-surface transition-transform ${
											stockUp ? "translate-x-4" : "translate-x-0"
										}`}
									/>
								</span>
							</button>

							{stockUp && (
								<label className="mt-3 block">
									<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
										First ship date
									</span>
									<input
										type="date"
										value={firstShipDate}
										onChange={(event) => {
											setFirstShipDate(event.target.value);
											setStatus(null);
											setOrderUrl(null);
										}}
										className="mt-1 w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-zinc-400"
									/>
								</label>
							)}

							<ul className="mt-3 space-y-1 text-[12px] text-zinc-500">
								{catalog.stockUpTiers.map((tier) => (
									<li
										key={tier.bottles}
										className={
											stockUp && totals.discountPercent === tier.percent
												? "font-semibold text-foreground"
												: ""
										}>
										{tier.bottles} bottles · {tier.percent}% off bottles
									</li>
								))}
							</ul>
						</div>

						<div>
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Order summary
							</p>
							<div className="mt-2 space-y-2 text-sm">
								<div className="flex justify-between text-zinc-600">
									<span>
										Bottles · {totals.bottleCount}
										{flavorPrice != null ? ` × ${formatMoney(flavorPrice)}` : ""}
									</span>
									<span>{formatMoney(totals.bottlesSubtotal)}</span>
								</div>
								{stockUp && (
									<div className="flex justify-between text-zinc-600">
										<span>
											Stock Up · {totals.discountPercent}% off bottles
										</span>
										<span>
											{totals.discountAmount > 0
												? `−${formatMoney(totals.discountAmount)}`
												: formatMoney(0)}
										</span>
									</div>
								)}
								<div className="flex justify-between text-zinc-600">
									<span>
										Add-ons · {totals.pumpCount}
										{pumpPrice != null ? ` × ${formatMoney(pumpPrice)}` : ""}
									</span>
									<span>{formatMoney(totals.pumpTotal)}</span>
								</div>
								<div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-semibold text-foreground">
									<span>Total</span>
									<span>{formatMoney(totals.total)}</span>
								</div>
							</div>
							{stockUp &&
								firstTier &&
								totals.bottleCount > 0 &&
								totals.bottleCount < firstTier.bottles && (
									<p className="mt-2 text-[12px] text-zinc-500">
										Add {firstTier.bottles - totals.bottleCount} more to unlock{" "}
										{firstTier.percent}% off.
									</p>
								)}
						</div>

						<div>
							<button
								type="button"
								onClick={handleCreateLink}
								disabled={!hasItems || isPending}
								className="w-full rounded-xl bg-black px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-40">
								{isPending ? "Creating link…" : "Create order link"}
							</button>
							{orderUrl && (
								<div className="mt-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
									<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
										{stockUp ? "Recharge checkout" : "Shopify checkout"}
									</p>
									<a
										href={orderUrl}
										target="_blank"
										rel="noopener noreferrer"
										className="mt-1 block break-all text-[13px] font-medium leading-relaxed text-foreground underline decoration-zinc-300 underline-offset-2 hover:decoration-black">
										{orderUrl}
									</a>
									<button
										type="button"
										onClick={copyOrderUrl}
										className="mt-2 text-[12px] font-medium text-zinc-500 hover:text-foreground">
										{copied ? "Copied" : "Copy link"}
									</button>
								</div>
							)}
							{status && (
								<p
									className={`mt-3 text-[13px] leading-relaxed ${
										orderUrl ? "text-zinc-600" : "text-red-700"
									}`}>
									{status}
								</p>
							)}
						</div>
					</div>
				</aside>
			</div>
		</div>
	);
}

function ProductCard({
	product,
	quantity,
	onQuantityChange,
	badge,
}: {
	product: StoreCatalogProduct;
	quantity: number;
	onQuantityChange: (next: number) => void;
	badge?: string;
}) {
	const selected = quantity > 0;

	return (
		<div
			className={`overflow-hidden rounded-2xl border bg-surface transition-shadow ${
				selected
					? "border-black shadow-[0_8px_24px_-16px_rgba(0,0,0,0.45)]"
					: "border-zinc-200"
			}`}>
			<div className="relative aspect-square bg-surface">
				{PRODUCT_IMAGES[product.imageFile] ? (
					<Image
						src={PRODUCT_IMAGES[product.imageFile]}
						alt={product.name}
						fill
						sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 25vw"
						className="object-contain p-4"
					/>
				) : (
					<div className="flex h-full items-center justify-center px-6 text-center text-sm font-medium text-zinc-400">
						{product.name}
					</div>
				)}
				{badge && (
					<span className="absolute left-3 top-3 rounded-full bg-surface/95 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-600">
						{badge}
					</span>
				)}
			</div>
			<div className="p-4">
				<div className="flex items-start justify-between gap-3">
					<div>
						<p className="text-sm font-semibold text-foreground">
							{product.name}
						</p>
						<p className="mt-0.5 text-sm text-zinc-500">
							{formatMoney(product.price)}
						</p>
					</div>
					<div className="flex items-center gap-2">
						<button
							type="button"
							onClick={() => onQuantityChange(quantity - 1)}
							disabled={quantity === 0}
							aria-label={`Remove one ${product.name}`}
							className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-lg leading-none text-foreground hover:bg-zinc-50 disabled:opacity-30">
							−
						</button>
						<span className="w-5 text-center text-sm font-semibold tabular-nums text-foreground">
							{quantity}
						</span>
						<button
							type="button"
							onClick={() => onQuantityChange(quantity + 1)}
							aria-label={`Add one ${product.name}`}
							className="flex h-8 w-8 items-center justify-center rounded-lg bg-black text-lg leading-none text-white hover:bg-zinc-800">
							+
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}
