"use client";

import { useEffect, useState } from "react";
import { fetchCustomerContext } from "../actions/get-customer-context";
import { formatCurrency } from "../_shared/format";
import type { CustomerContextView } from "../_shared/queue-types";

type CustomerContextPanelProps = {
	customerName: string | null;
	customerEmail: string;
};

export function CustomerContextPanel({
	customerName,
	customerEmail,
}: CustomerContextPanelProps) {
	const [context, setContext] = useState<CustomerContextView | null>(null);
	const [loading, setLoading] = useState(true);
	const displayName = customerName?.trim() || customerEmail || "Unknown customer";
	const showEmail = Boolean(customerEmail) && displayName !== customerEmail;

	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		setContext(null);
		void fetchCustomerContext(customerEmail)
			.then((result) => {
				if (cancelled) return;
				setContext(result);
				setLoading(false);
			})
			.catch(() => {
				if (cancelled) return;
				setContext(null);
				setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [customerEmail]);

	return (
		<div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
			<div className="min-w-0">
				<h2 className="truncate text-base font-semibold tracking-tight text-foreground">
					Customer context
				</h2>
				<p className="mt-1 truncate text-[13px] text-zinc-500">{displayName}</p>
				{showEmail && (
					<p className="truncate text-[12px] text-zinc-400">{customerEmail}</p>
				)}
			</div>

			{loading ? (
				<p className="mt-8 text-center text-sm text-zinc-400">Loading context…</p>
			) : !context || context.emailCount === 0 ? (
				<p className="mt-8 text-center text-sm text-zinc-400">
					No customer emails recorded yet.
				</p>
			) : (
				<>
					{context.kind && (
						<p className="mt-4 inline-flex rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-medium text-violet-800">
							{context.kind}
						</p>
					)}
					{context.summary && (
						<p className="mt-3 text-[13px] leading-relaxed text-zinc-700">
							{context.summary}
						</p>
					)}
					{context.comparison && (
						<div className="mt-4">
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Summary
							</p>
							<p className="mt-1.5 text-[13px] leading-relaxed text-zinc-700">
								{context.comparison}
							</p>
						</div>
					)}
					{context.stale && context.summary && (
						<p className="mt-2 text-[12px] text-zinc-400">
							Updating from their latest emails.
						</p>
					)}
					{context.habits.length > 0 && (
						<ul className="mt-3 space-y-1.5">
							{context.habits.map((habit) => (
								<li
									key={habit}
									className="text-[13px] leading-snug text-zinc-600">
									{habit}
								</li>
							))}
						</ul>
					)}

					<section className="mt-5 overflow-hidden rounded-2xl border border-zinc-200 bg-surface">
						<div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Emails
							</p>
							<p className="text-[13px] font-medium text-zinc-800">
								{context.emailCount === 1
									? "1 email"
									: `${context.emailCount} emails`}
							</p>
						</div>
						<ul>
							{context.countsByType.map((row) => (
								<li
									key={row.type}
									className="flex items-center justify-between border-b border-zinc-100 px-4 py-2.5 last:border-b-0">
									<span className="text-[13px] text-zinc-700">{row.label}</span>
									<span className="text-[13px] font-medium text-zinc-800">
										{row.count}
									</span>
								</li>
							))}
						</ul>
						{context.followUpCount > 0 && (
							<p className="border-t border-zinc-100 px-4 py-2.5 text-[12px] text-zinc-500">
								{context.followUpCount === 1
									? "Includes 1 follow-up on an open thread."
									: `Includes ${context.followUpCount} follow-ups on an open thread.`}
							</p>
						)}
					</section>

					{context.shopify ? (
						<section className="mt-2 overflow-hidden rounded-2xl border border-zinc-200 bg-surface">
							<p className="border-b border-zinc-100 px-4 py-3 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Shopify
							</p>
							<Fact label="Orders" value={orderLabel(context.shopify.orderCount)} />
							<Fact
								label="Lifetime spend"
								value={formatCurrency(
									context.shopify.lifetimeSpend,
									context.shopify.currencyCode ?? "USD",
								)}
							/>
							<Fact
								label="RFM group"
								value={formatToken(context.shopify.rfmGroup)}
							/>
							<Fact
								label="Subscriber"
								value={formatToken(context.shopify.subscriberStatus)}
								last
							/>
						</section>
					) : context.shopifyChecked ? (
						<p className="mt-4 text-[13px] text-zinc-500">
							No Shopify customer matched this email.
						</p>
					) : null}
				</>
			)}
		</div>
	);
}

function Fact({
	label,
	value,
	last = false,
}: {
	label: string;
	value: string;
	last?: boolean;
}) {
	return (
		<div
			className={
				last
					? "flex items-center justify-between px-4 py-2.5"
					: "flex items-center justify-between border-b border-zinc-100 px-4 py-2.5"
			}>
			<span className="text-[13px] text-zinc-500">{label}</span>
			<span className="text-[13px] font-medium text-zinc-800">{value}</span>
		</div>
	);
}

function orderLabel(count: number): string {
	return count === 1 ? "1 order" : `${count} orders`;
}

function formatToken(value: string | null): string {
	if (!value?.trim()) return "—";
	return value
		.toLowerCase()
		.split(/[_\s]+/)
		.filter(Boolean)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}
