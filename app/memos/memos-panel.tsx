"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import {
	createMemo,
	deleteMemo,
	setMemoActive,
	type MemoActionState,
} from "./actions";
import {
	MEMO_KIND_LABELS,
	MEMO_KINDS,
	type MemoListItem,
} from "@/lib/memos/types";

const emptyState: MemoActionState = {};

const fieldClass =
	"mt-1 w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400";

export function MemosPanel({ memos }: { memos: MemoListItem[] }) {
	const [state, formAction, pending] = useActionState(createMemo, emptyState);
	const [formKey, setFormKey] = useState(0);
	const submitted = useRef(false);

	useEffect(() => {
		if (pending) submitted.current = true;
	}, [pending]);

	useEffect(() => {
		if (!submitted.current || pending || state.error) return;
		submitted.current = false;
		setFormKey((key) => key + 1);
	}, [pending, state.error]);

	return (
		<div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
			<form key={formKey} action={formAction} className="space-y-3 rounded-xl border border-zinc-200 bg-surface p-4">
				<label className="block">
					<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						Title
					</span>
					<input
						name="title"
						required
						maxLength={160}
						placeholder="Peach Cobbler restock"
						className={fieldClass}
					/>
				</label>
				<label className="block">
					<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						Kind
					</span>
					<select name="kind" required defaultValue="product" className={fieldClass}>
						{MEMO_KINDS.map((kind) => (
							<option key={kind} value={kind}>
								{MEMO_KIND_LABELS[kind]}
							</option>
						))}
					</select>
				</label>
				<label className="block">
					<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						Context
					</span>
					<textarea
						name="context"
						required
						rows={5}
						maxLength={8000}
						placeholder="What agents should tell customers about this product, operation, or logistics situation."
						className={fieldClass}
					/>
				</label>
				{state.error ? <p className="text-sm text-red-600">{state.error}</p> : null}
				<button
					type="submit"
					disabled={pending}
					className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50">
					{pending ? "Saving…" : "Create memo"}
				</button>
			</form>

			{memos.length === 0 ? (
				<p className="text-sm text-zinc-500">No memos yet. Active memos show up in the reply box.</p>
			) : (
				<ul className="flex flex-col gap-3">
					{memos.map((memo) => (
						<MemoRow key={memo.id} memo={memo} />
					))}
				</ul>
			)}
		</div>
	);
}

function MemoRow({ memo }: { memo: MemoListItem }) {
	const [pending, startTransition] = useTransition();
	const preview = memo.context.replace(/\s+/g, " ").trim();

	function toggle() {
		startTransition(async () => {
			await setMemoActive(memo.id, !memo.active);
		});
	}

	function remove() {
		if (!window.confirm(`Delete “${memo.title}”?`)) return;
		startTransition(async () => {
			await deleteMemo(memo.id);
		});
	}

	return (
		<li className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-surface px-4 py-3">
			<span
				title={memo.active ? "Active" : "Inactive"}
				className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
					memo.active ? "bg-emerald-500" : "bg-red-500"
				}`}
			/>
			<div className="min-w-0 flex-1">
				<div className="flex items-center gap-2">
					<p className="truncate text-sm font-medium text-foreground">{memo.title}</p>
					<span className="shrink-0 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						{MEMO_KIND_LABELS[memo.kind]}
					</span>
				</div>
				<p className="mt-1 line-clamp-3 text-[13px] leading-snug text-zinc-500">{preview}</p>
			</div>
			<button
				type="button"
				disabled={pending}
				onClick={toggle}
				className="inline-flex h-8 shrink-0 items-center rounded-md px-2.5 text-[13px] font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-50">
				{memo.active ? "Disable" : "Enable"}
			</button>
			<button
				type="button"
				aria-label={`Delete ${memo.title}`}
				title="Delete memo"
				disabled={pending}
				onClick={remove}
				className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-red-600 disabled:opacity-50">
				<Trash2 className="h-4 w-4" />
			</button>
		</li>
	);
}
