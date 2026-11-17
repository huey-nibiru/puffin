"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { formatShortDate } from "../_shared/format";
import {
	createTicketFromOrderUpdate,
	dismissOrderUpdate,
} from "./actions";
import {
	TYPE_LABELS,
	type OrderUpdateListItem,
} from "./types";

type OrderUpdatesListProps = {
	updates: OrderUpdateListItem[];
	filtered?: boolean;
};

export function OrderUpdatesList({ updates, filtered = false }: OrderUpdatesListProps) {
	if (updates.length === 0) {
		return (
			<div className="flex flex-1 items-center justify-center px-6 py-16 text-center">
				<div>
					<p className="text-sm font-medium text-foreground">
						{filtered ? "No matching workflows" : "No workflows"}
					</p>
					<p className="mt-1 text-sm text-zinc-500">
						{filtered
							? "Try a different status, workflow, or Shopify order filter."
							: "Shopify Flow workflows will show up here."}
					</p>
				</div>
			</div>
		);
	}

	return (
		<ul className="divide-y divide-zinc-100 overflow-y-auto">
			{updates.map((update) => (
				<OrderUpdateRow key={update.id} update={update} />
			))}
		</ul>
	);
}

function OrderUpdateRow({ update }: { update: OrderUpdateListItem }) {
	const router = useRouter();
	const [error, setError] = useState<string | null>(null);
	const [pending, startTransition] = useTransition();

	function createTicket() {
		setError(null);
		startTransition(async () => {
			const result = await createTicketFromOrderUpdate(update.id);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			router.push(`/main?ticket=${result.ticketId}`);
			router.refresh();
		});
	}

	function dismiss() {
		setError(null);
		startTransition(async () => {
			const result = await dismissOrderUpdate(update.id);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			router.refresh();
		});
	}

	const isNew = update.status === "new";

	return (
		<li
			className={`px-4 py-3.5 lg:px-6 ${
				isNew ? "bg-surface" : "bg-surface-muted/40"
			}`}>
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-2">
						<span className="text-sm font-semibold text-foreground">
							{update.orderName}
						</span>
						<span
							className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
								isNew
									? "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80"
									: "bg-zinc-100 text-zinc-600 ring-1 ring-zinc-200/80"
							}`}>
							{TYPE_LABELS[update.type]}
						</span>
						{update.status === "ticketed" && (
							<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Ticket created
							</span>
						)}
						{update.status === "dismissed" && (
							<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Dismissed
							</span>
						)}
					</div>
					<p className="mt-1 text-sm text-zinc-600">{update.summary}</p>
					<p className="mt-1 text-xs text-zinc-400">
						{[
							update.customerEmail,
							formatShortDate(update.createdAt),
						]
							.filter(Boolean)
							.join(" · ")}
					</p>
					{error ? (
						<p className="mt-2 text-xs text-red-600">{error}</p>
					) : null}
				</div>

				<div className="flex shrink-0 flex-wrap items-center gap-2">
					{update.adminUrl ? (
						<a
							href={update.adminUrl}
							target="_blank"
							rel="noreferrer"
							className="rounded-md px-2.5 py-1.5 text-[13px] font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-foreground">
							Shopify
						</a>
					) : null}
					{isNew ? (
						<>
							<button
								type="button"
								disabled={pending}
								onClick={dismiss}
								className="rounded-md px-2.5 py-1.5 text-[13px] font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-foreground disabled:opacity-50">
								Dismiss
							</button>
							<button
								type="button"
								disabled={pending}
								onClick={createTicket}
								className="rounded-md bg-foreground px-2.5 py-1.5 text-[13px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50">
								{pending ? "Creating…" : "Create ticket"}
							</button>
						</>
					) : update.ticketId ? (
						<Link
							href={`/main?ticket=${update.ticketId}`}
							className="rounded-md bg-foreground px-2.5 py-1.5 text-[13px] font-medium text-background transition-opacity hover:opacity-90">
							Open {update.ticketNumber}
						</Link>
					) : null}
				</div>
			</div>
		</li>
	);
}
