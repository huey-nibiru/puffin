"use client";

import { useEffect, useState } from "react";
import { loadCustomerContext } from "../actions/load-customer-context";
import type { CustomerContextView } from "@/lib/customer-context/view";
import { CloseIcon } from "../_shared/icons";
import { useTicketMobile } from "../shell/ticket-mobile";

type CustomerContextPanelProps = {
	email: string | null;
	name: string | null;
};

export function CustomerContextPanel({ email, name }: CustomerContextPanelProps) {
	const { closeDetails } = useTicketMobile();
	const [view, setView] = useState<CustomerContextView | null>(null);
	const [loading, setLoading] = useState(true);
	const displayName = name?.trim() || null;
	const displayEmail = email?.trim() || null;

	useEffect(() => {
		let cancelled = false;
		loadCustomerContext(displayEmail ?? "")
			.then((result) => {
				if (!cancelled) setView(result);
			})
			.catch((error) => {
				console.error("Customer context load failed:", error);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [displayEmail]);

	return (
		<div className="flex h-full min-h-0 flex-col">
			<div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
				<button
					type="button"
					onClick={closeDetails}
					aria-label="Close customer context"
					className="mb-3 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-surface/70 lg:hidden">
					<CloseIcon className="h-4 w-4" />
				</button>
				<h2 className="truncate text-base font-semibold tracking-tight text-foreground">
					Customer context
				</h2>
				{displayName && (
					<p className="mt-3 truncate text-[15px] font-semibold tracking-tight text-foreground">
						{displayName}
					</p>
				)}
				{displayEmail && (
					<p className="mt-1 truncate text-[13px] text-zinc-500">{displayEmail}</p>
				)}

				{loading ? (
					<p className="mt-4 text-sm text-zinc-500">Loading context…</p>
				) : view && !view.recorded ? (
					<p className="mt-4 text-sm text-zinc-500">
						No customer emails recorded yet.
					</p>
				) : view ? (
					<ContextBody view={view} />
				) : null}
			</div>
		</div>
	);
}

function ContextBody({ view }: { view: CustomerContextView }) {
	return (
		<>
			{view.kind && (
				<p className="mt-4 text-[13px] font-medium text-foreground">{view.kind}</p>
			)}
			{view.portrait && (
				<p className="mt-2 text-[13px] leading-relaxed text-zinc-600">
					{view.portrait}
				</p>
			)}

			<p className="mt-4 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				Summary
			</p>
			{view.comparison && (
				<p className="mt-1 text-[13px] leading-relaxed text-zinc-700">
					{view.comparison}
				</p>
			)}

			{view.habits.length > 0 && (
				<ul className="mt-4 space-y-1.5 text-[13px] leading-snug text-zinc-700">
					{view.habits.map((habit, index) => (
						<li key={`${index}-${habit}`}>{habit}</li>
					))}
				</ul>
			)}

			<div className="mt-5">
				<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					Emails
				</p>
				<ul className="mt-2 space-y-1">
					{view.counts.map((row) => (
						<li
							key={row.label}
							className="flex items-baseline justify-between gap-3 text-[13px] text-zinc-700">
							<span>{row.label}</span>
							<span className="tabular-nums text-zinc-500">{row.count}</span>
						</li>
					))}
				</ul>
				<p className="mt-2 text-[13px] text-zinc-600">{view.followUps}</p>
			</div>

			{view.shopify && (
				<div className="mt-5">
					<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						Shopify
					</p>
					{view.shopify.matched ? (
						<dl className="mt-2 space-y-1.5 text-[13px]">
							<Fact label="Orders" value={view.shopify.orders} />
							<Fact label="Lifetime spend" value={view.shopify.lifetimeSpend} />
							<Fact label="RFM group" value={view.shopify.rfmGroup} />
							<Fact label="Subscriber" value={view.shopify.subscriber} />
						</dl>
					) : (
						<p className="mt-2 text-[13px] leading-relaxed text-zinc-600">
							No Shopify customer matched this email.
						</p>
					)}
				</div>
			)}
		</>
	);
}

function Fact({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex items-baseline justify-between gap-3">
			<dt className="text-zinc-500">{label}</dt>
			<dd className="text-right text-zinc-800">{value}</dd>
		</div>
	);
}
