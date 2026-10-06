"use client";

import { useMemo, useState, type ReactNode } from "react";
import { MapPin, Star } from "lucide-react";
import { cn } from "../_shared/cn";
import {
	formatCurrency,
	formatLongDate,
	formatShortDate,
	formatShopifyStatus,
} from "../_shared/format";
import { ChevronDownIcon } from "../_shared/icons";
import type {
	CustomerProfile,
	CustomerRecentOrder,
	CustomerStandingTone,
} from "../_shared/queue-types";

const COLLAPSED_ORDER_COUNT = 4;

const STANDING_PILL_CLASS: Record<CustomerStandingTone, string> = {
	good: "bg-emerald-100 text-emerald-800",
	neutral: "bg-zinc-100 text-zinc-700",
	caution: "bg-amber-100 text-amber-900",
	alert: "bg-red-100 text-red-800",
};

type CustomerProfileCardProps = {
	profile: CustomerProfile;
};

export function CustomerProfileCard({ profile }: CustomerProfileCardProps) {
	const [detailsExpanded, setDetailsExpanded] = useState(false);
	const [ordersExpanded, setOrdersExpanded] = useState(false);
	const visibleOrders = ordersExpanded
		? profile.recentOrders
		: profile.recentOrders.slice(0, COLLAPSED_ORDER_COUNT);
	const canToggleOrders = profile.recentOrders.length > COLLAPSED_ORDER_COUNT;

	const spendLabel = `${
		profile.orderCount === 1 ? "1 order" : `${profile.orderCount} orders`
	} · ${formatCurrency(profile.lifetimeSpend)} lifetime`;

	return (
		<div className="mt-5">
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				Customer
			</p>

			<div className="mt-2 overflow-hidden rounded-2xl border border-zinc-200 bg-surface">
				<div className="px-3 pt-3">
					<div className="rounded-xl border border-zinc-100 bg-surface-muted p-3">
						<div className="flex items-start gap-3">
							<span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-violet-200/80 text-[13px] font-semibold text-violet-900">
								{profile.initials}
							</span>
							<div className="min-w-0 flex-1">
								<CustomerName
									name={profile.name ?? "Unknown customer"}
									href={profile.shopifyAdminUrl}
								/>
								<span
									className={cn(
										"mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide",
										STANDING_PILL_CLASS[profile.standing.tone],
									)}>
									<Star className="h-3 w-3 fill-current" aria-hidden />
									{profile.standing.label.toUpperCase()}
								</span>
								<p className="mt-1.5 inline-flex max-w-full truncate rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-medium text-violet-800">
									{spendLabel}
								</p>
							</div>
						</div>
					</div>

					<ActivityChart months={profile.monthlyActivity} />
				</div>

				<Section>
					<ProfileField
						label="Replacements issued"
						value={String(profile.replacementsSent)}
					/>
					<ProfileField
						label="Refunds issued"
						value={String(profile.refundsIssued)}
					/>
					{/* FLAG: goodwillSpent is newly computed — refund totals + replacement estimate. */}
					<ProfileField
						label="Goodwill spent"
						value={formatCurrency(profile.goodwillSpent)}
					/>
					<ProfileField
						label="Last resolution"
						value={
							profile.lastResolution
								? `${formatShortDate(profile.lastResolution.at)} · ${
										profile.lastResolution.kind
									}`
								: "—"
						}
					/>
				</Section>

				<Section last={!detailsExpanded}>
					<ProfileField label="Email" value={profile.email} />
					<ProfileField label="Phone" value={profile.phone ?? "—"} />
					<ProfileField
						label="Customer since"
						value={profile.customerSince ?? "—"}
					/>
				</Section>

				{!detailsExpanded && (
					<DetailsToggle
						expanded={false}
						onToggle={() => setDetailsExpanded(true)}
					/>
				)}

				{detailsExpanded && (
					<>
						<Section>
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Ship to
							</p>
							<AddressBlock address={profile.shippingAddress} />
						</Section>

						<Section>
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Tags
							</p>
							{profile.tags.length === 0 ? (
								<p className="mt-1.5 text-sm text-zinc-400">No tags on file.</p>
							) : (
								<div className="mt-1.5 flex flex-wrap gap-1.5">
									{profile.tags.map((tag) => (
										<span
											key={tag}
											className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[11px] text-zinc-600">
											{tag}
										</span>
									))}
								</div>
							)}
						</Section>

						{profile.shopifyNote && (
							<Section>
								<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
									Note
								</p>
								{/* FLAG: text is Shopify Customer.note — confirm vs metafield. */}
								<p className="mt-1.5 text-[13px] leading-5 text-zinc-600 italic">
									{profile.shopifyNote}
								</p>
							</Section>
						)}

						<Section>
							<div className="flex items-baseline justify-between gap-2">
								<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
									Subscription
								</p>
								{profile.subscription?.provider && (
									<p className="text-[11px] text-zinc-400">
										{profile.subscription.provider}
									</p>
								)}
							</div>
							{profile.subscription ? (
								<SubscriptionCard subscription={profile.subscription} />
							) : (
								<p className="mt-1.5 text-sm text-zinc-400">
									This customer does not have a subscription.
								</p>
							)}
						</Section>

						<Section last>
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Recent orders
							</p>
							{profile.recentOrders.length === 0 ? (
								<p className="mt-1.5 text-sm text-zinc-400">No orders on file.</p>
							) : (
								<div className="mt-1.5">
									<ul className="space-y-2">
										{visibleOrders.map((order) => (
											<RecentOrderRow key={order.id} order={order} />
										))}
									</ul>
									{canToggleOrders && (
										<button
											type="button"
											onClick={() => setOrdersExpanded((open) => !open)}
											className="mt-2 flex w-full items-center justify-center gap-1 py-1 text-[12px] font-medium text-zinc-500 transition-colors hover:text-zinc-800">
											{ordersExpanded ? "Show less" : "Show more"}
											<ChevronDownIcon
												className={cn(
													"h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform",
													ordersExpanded && "rotate-180",
												)}
											/>
										</button>
									)}
								</div>
							)}
						</Section>

						<DetailsToggle
							expanded
							onToggle={() => setDetailsExpanded(false)}
						/>
					</>
				)}
			</div>
		</div>
	);
}

function CustomerName({ name, href }: { name: string; href: string | null }) {
	const className =
		"truncate text-[15px] font-semibold tracking-tight text-foreground";
	if (!href) return <p className={className}>{name}</p>;
	return (
		<a
			href={href}
			target="_blank"
			rel="noreferrer"
			title="Open customer in Shopify"
			className={cn(className, "block underline-offset-2 hover:underline")}>
			{name}
		</a>
	);
}

function DetailsToggle({
	expanded,
	onToggle,
}: {
	expanded: boolean;
	onToggle: () => void;
}) {
	return (
		<button
			type="button"
			aria-expanded={expanded}
			onClick={onToggle}
			className="flex w-full items-center justify-center gap-1 border-t border-zinc-100 py-2 text-[12px] font-medium text-zinc-500 transition-colors hover:text-zinc-800">
			{expanded ? "Show less" : "Show more"}
			<ChevronDownIcon
				className={cn(
					"h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform",
					expanded && "rotate-180",
				)}
			/>
		</button>
	);
}

function Section({
	children,
	last = false,
}: {
	children: ReactNode;
	last?: boolean;
}) {
	return (
		<div
			className={cn(
				"space-y-2.5 px-4 py-3",
				last ? "" : "border-b border-zinc-100",
			)}>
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
			<p className="mt-0.5 break-words text-[13px] text-zinc-800">{value}</p>
		</div>
	);
}

function ActivityChart({
	months,
}: {
	months: CustomerProfile["monthlyActivity"];
}) {
	const max = useMemo(
		() => Math.max(1, ...months.map((month) => month.value)),
		[months],
	);
	const start = months[0]?.label;
	const end = months[months.length - 1]?.label;

	return (
		<div className="px-1 pt-3 pb-1">
			<div className="flex h-8 items-end gap-1.5">
				{months.map((month) => {
					const height = Math.max(3, Math.round((month.value / max) * 32));
					return (
						<div
							key={month.key}
							className="flex flex-1 justify-center"
							title={`${month.label}: ${month.value} ${
								month.value === 1 ? "order" : "orders"
							}`}>
							<div
								className="w-full max-w-[10px] rounded-sm bg-violet-300/80"
								style={{ height }}
							/>
						</div>
					);
				})}
			</div>
			{start && end && (
				<div className="mt-1 flex justify-between text-[10px] font-medium tracking-wide text-zinc-400">
					<span>{start}</span>
					<span>{end}</span>
				</div>
			)}
		</div>
	);
}

function AddressBlock({
	address,
}: {
	address: CustomerProfile["shippingAddress"];
}) {
	const [copied, setCopied] = useState(false);
	const street = address?.street ?? "—";
	const cityLine = address?.cityLine ?? "";
	const copyText = [address?.street, address?.cityLine]
		.filter(Boolean)
		.join("\n");

	async function copyAddress() {
		if (!copyText) return;
		try {
			await navigator.clipboard.writeText(copyText);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	}

	return (
		<div className="mt-1.5">
			<div className="flex items-center gap-1.5">
				<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					Address
				</p>
				<button
					type="button"
					onClick={copyAddress}
					disabled={!copyText}
					title={copied ? "Copied" : "Copy address"}
					className="rounded p-0.5 text-zinc-400 transition-colors hover:text-zinc-700 disabled:opacity-40">
					<MapPin className="h-3.5 w-3.5" />
					<span className="sr-only">{copied ? "Copied" : "Copy address"}</span>
				</button>
				{copied && (
					<span className="text-[10px] font-medium text-zinc-400">Copied</span>
				)}
			</div>
			<p className="mt-0.5 text-[13px] text-zinc-800">{street}</p>
			{cityLine && (
				<p className="text-[13px] text-zinc-800">{cityLine}</p>
			)}
		</div>
	);
}

function SubscriptionCard({
	subscription,
}: {
	subscription: NonNullable<CustomerProfile["subscription"]>;
}) {
	const statusLabel = formatShopifyStatus(subscription.status) ?? subscription.status;
	const headline = subscription.planName
		? `${statusLabel} · ${subscription.planName}`
		: statusLabel;
	const nextChargeParts = [
		subscription.nextChargeAt
			? `next charge ${formatLongDate(subscription.nextChargeAt)}`
			: null,
		subscription.amount != null ? formatCurrency(subscription.amount) : null,
	].filter(Boolean);
	const isActive = subscription.status === "active";

	return (
		<div className="mt-1.5 rounded-xl bg-violet-50 px-3 py-2.5">
			<div className="flex items-start gap-2">
				<span
					className={cn(
						"mt-1.5 h-2 w-2 shrink-0 rounded-full",
						isActive ? "bg-emerald-500" : "bg-zinc-400",
					)}
				/>
				<div className="min-w-0">
					<p className="text-[13px] font-medium text-zinc-800">{headline}</p>
					{nextChargeParts.length > 0 && (
						<p className="mt-0.5 text-[12px] text-zinc-500">
							{nextChargeParts.join(" · ")}
						</p>
					)}
				</div>
			</div>
		</div>
	);
}

function RecentOrderRow({ order }: { order: CustomerRecentOrder }) {
	const nameClass = "min-w-0 truncate text-[13px] font-medium text-zinc-800";
	const orderName = order.adminUrl ? (
		<a
			href={order.adminUrl}
			target="_blank"
			rel="noreferrer"
			title="Open order in Shopify"
			className={cn(nameClass, "underline-offset-2 hover:underline")}>
			{order.name}
		</a>
	) : (
		<p className={nameClass}>{order.name}</p>
	);

	return (
		<li className="flex items-center gap-2">
			<span
				className={cn("h-2 w-2 shrink-0 rounded-full", orderDotClass(order))}
			/>
			{orderName}
			<p className="shrink-0 text-[12px] text-zinc-400">
				{formatShortDate(order.createdAt)}
			</p>
			{order.isCurrent && (
				<span className="shrink-0 rounded px-1.5 py-px text-[9px] font-semibold tracking-wide text-zinc-400 uppercase">
					Current
				</span>
			)}
			<p className="ml-auto shrink-0 text-[13px] font-medium text-zinc-800">
				{formatCurrency(order.total)}
			</p>
		</li>
	);
}

function orderDotClass(order: CustomerRecentOrder): string {
	if (order.cancelled) return "bg-zinc-300";
	if (order.isCurrent) return "bg-emerald-500";
	const status = (order.fulfillmentStatus ?? "").toLowerCase();
	if (status === "fulfilled") return "bg-emerald-500";
	if (status === "partial" || status === "in_progress") return "bg-amber-400";
	return "bg-sky-400";
}
