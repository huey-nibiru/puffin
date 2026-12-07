"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { TICKET_CATEGORY_LABELS } from "@/app/ticket-queue/_shared/action-types";
import {
	addBriefingItem,
	approveBriefingItem,
	removeBriefingItem,
	setBriefingItemPinned,
	updateBriefingItem,
	type BriefingActionState,
} from "@/lib/briefing/actions";
import { TICKET_CATEGORIES, type BriefingItem } from "@/lib/briefing/types";

const emptyState: BriefingActionState = {};

export type BriefingPanelData = {
	id: string;
	updatedAt: string;
	items: BriefingItem[];
} | null;

export function BriefingPanel({ briefing }: { briefing: BriefingPanelData }) {
	const baseId = briefing?.id ?? "";

	return (
		<div className="max-w-2xl space-y-8">
			{briefing?.items.length ? (
				<ul className="space-y-3">
					{briefing.items.map((item) => (
						<li key={item.id}>
							<BriefingItemCard item={item} baseId={baseId} />
						</li>
					))}
				</ul>
			) : (
				<div className="rounded-xl border border-dashed border-zinc-300 px-4 py-6">
					<p className="text-sm leading-relaxed text-zinc-600">
						Nothing is on the memo yet. Add a situation the team is telling
						customers about, such as a restock or a shipping delay. Drafts for
						matching tickets will use it.
					</p>
				</div>
			)}
			<AddItemForm baseId={baseId} />
		</div>
	);
}

function BriefingItemCard({ item, baseId }: { item: BriefingItem; baseId: string }) {
	const [editing, setEditing] = useState(false);
	if (editing) {
		return (
			<ItemForm
				baseId={baseId}
				item={item}
				onDone={() => setEditing(false)}
			/>
		);
	}

	return (
		<article className="rounded-xl border border-zinc-200 bg-surface p-4">
			<div className="flex flex-wrap items-center gap-2">
				<StatusPill status={item.status} />
				{item.pinned && (
					<span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
						Pinned
					</span>
				)}
				<span className="text-[12px] text-zinc-400">
					through {item.reviewBy}
				</span>
			</div>
			<h2 className="mt-2 text-sm font-semibold text-foreground">{item.summary}</h2>
			<p className="mt-1 text-sm leading-relaxed text-zinc-700">
				{item.customerMessage}
			</p>
			<p className="mt-2 text-[12px] leading-relaxed text-zinc-500">
				{item.categories.map((category) => TICKET_CATEGORY_LABELS[category] ?? category).join(", ")}
				{" · "}
				{item.matchTitles.length
					? item.matchTitles.join(", ")
					: "Any order in these categories"}
			</p>
			<ItemButtons item={item} baseId={baseId} onEdit={() => setEditing(true)} />
		</article>
	);
}

function ItemButtons({
	item,
	baseId,
	onEdit,
}: {
	item: BriefingItem;
	baseId: string;
	onEdit: () => void;
}) {
	const [error, setError] = useState<string | null>(null);
	const [pending, startTransition] = useTransition();

	function run(
		action: (formData: FormData) => Promise<BriefingActionState>,
		extra?: Record<string, string>,
	) {
		const formData = new FormData();
		formData.set("baseId", baseId);
		formData.set("itemId", item.id);
		for (const [key, value] of Object.entries(extra ?? {})) formData.set(key, value);
		setError(null);
		startTransition(async () => {
			const result = await action(formData);
			if (result.error) setError(result.error);
		});
	}

	return (
		<div className="mt-3">
			<div className="flex flex-wrap gap-2">
				<button
					type="button"
					onClick={onEdit}
					className="rounded-lg border border-zinc-200 px-3 py-1.5 text-[13px] font-medium text-foreground hover:bg-zinc-50">
					Edit
				</button>
				<button
					type="button"
					disabled={pending}
					onClick={() =>
						run(setBriefingItemPinned, { pinned: item.pinned ? "false" : "true" })
					}
					className="rounded-lg border border-zinc-200 px-3 py-1.5 text-[13px] font-medium text-foreground hover:bg-zinc-50 disabled:opacity-50">
					{item.pinned ? "Unpin" : "Pin"}
				</button>
				{item.status === "proposed" && (
					<button
						type="button"
						disabled={pending}
						onClick={() => run(approveBriefingItem)}
						className="rounded-lg border border-zinc-200 px-3 py-1.5 text-[13px] font-medium text-foreground hover:bg-zinc-50 disabled:opacity-50">
						Approve
					</button>
				)}
				<button
					type="button"
					disabled={pending}
					onClick={() => run(removeBriefingItem)}
					className="rounded-lg border border-zinc-200 px-3 py-1.5 text-[13px] font-medium text-red-600 hover:bg-red-50 disabled:opacity-50">
					Remove
				</button>
			</div>
			{error && <p className="mt-2 text-sm text-red-600">{error}</p>}
		</div>
	);
}

function AddItemForm({ baseId }: { baseId: string }) {
	return (
		<section>
			<h2 className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				Add a situation
			</h2>
			<div className="mt-2">
				<ItemForm baseId={baseId} item={null} onDone={() => undefined} />
			</div>
		</section>
	);
}

function ItemForm({
	baseId,
	item,
	onDone,
}: {
	baseId: string;
	item: BriefingItem | null;
	onDone: () => void;
}) {
	const action = item ? updateBriefingItem : addBriefingItem;
	const [state, formAction, pending] = useActionState(action, emptyState);
	const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
	const nextWeek = useMemo(
		() => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
			.toISOString()
			.slice(0, 10),
		[]
	);

	return (
		<form action={formAction} className="space-y-3 rounded-xl border border-zinc-200 bg-surface p-4">
			<input type="hidden" name="baseId" value={baseId} />
			{item && <input type="hidden" name="itemId" value={item.id} />}
			<label className="block">
				<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					Summary
				</span>
				<input
					name="summary"
					required
					maxLength={280}
					defaultValue={item?.summary ?? ""}
					placeholder="Restock landed Nov 10, 1,000+ orders in the queue"
					className={fieldClass}
				/>
			</label>
			<label className="block">
				<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					What to tell customers
				</span>
				<textarea
					name="customerMessage"
					required
					maxLength={500}
					rows={3}
					defaultValue={item?.customerMessage ?? ""}
					placeholder="Ships this week, Monday at the latest."
					className={fieldClass}
				/>
			</label>
			<fieldset>
				<legend className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					Ticket categories
				</legend>
				<div className="mt-2 flex flex-wrap gap-2">
					{TICKET_CATEGORIES.map((category) => (
						<label
							key={category}
							className="flex items-center gap-1.5 rounded-md border border-zinc-200 px-2 py-1 text-[13px] text-zinc-700">
							<input
								type="checkbox"
								name="categories"
								value={category}
								defaultChecked={item ? item.categories.includes(category) : false}
							/>
							{TICKET_CATEGORY_LABELS[category] ?? category}
						</label>
					))}
				</div>
			</fieldset>
			<label className="block">
				<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					Products
				</span>
				<textarea
					name="matchTitles"
					rows={2}
					defaultValue={item?.matchTitles.join("\n") ?? ""}
					placeholder={"One product name or SKU per line\nLeave empty to cover every order in the categories above"}
					className={fieldClass}
				/>
			</label>
			<div className="grid gap-3 sm:grid-cols-2">
				<label className="block">
					<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						Started
					</span>
					<input
						type="date"
						name="startedOn"
						required
						defaultValue={item?.startedOn ?? today}
						className={fieldClass}
					/>
				</label>
				<label className="block">
					<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						Review by
					</span>
					<input
						type="date"
						name="reviewBy"
						required
						defaultValue={item?.reviewBy ?? nextWeek}
						className={fieldClass}
					/>
				</label>
			</div>
			<p className="text-[12px] leading-relaxed text-zinc-500">
				Drafts stop using this the day after the review date. Pin it if a later
				rewrite should leave the wording alone.
			</p>
			{state.error && <p className="text-sm text-red-600">{state.error}</p>}
			<div className="flex gap-2">
				<button
					type="submit"
					disabled={pending}
					className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50">
					{pending ? "Saving…" : item ? "Save" : "Add to the memo"}
				</button>
				{item && (
					<button
						type="button"
						onClick={onDone}
						className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-foreground hover:bg-zinc-50">
						Cancel
					</button>
				)}
			</div>
		</form>
	);
}

function StatusPill({ status }: { status: BriefingItem["status"] }) {
	const proposed = status === "proposed";
	return (
		<span
			className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
				proposed ? "bg-amber-100 text-amber-800" : "bg-zinc-100 text-zinc-700"
			}`}>
			{proposed ? "Proposed" : "Active"}
		</span>
	);
}

const fieldClass =
	"mt-1 w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400";
