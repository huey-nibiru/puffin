"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import {
	createMemo,
	deleteMemo,
	setMemoActive,
	type MemoFormState,
} from "@/lib/memos/actions";
import { MEMO_KIND_LABELS, MEMO_KINDS, type MemoKind } from "@/lib/memos/kinds";

export type MemoRow = {
	id: string;
	title: string;
	kind: MemoKind;
	context: string;
	active: boolean;
};

const initialState: MemoFormState = {};

const fieldClass =
	"w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400";

function preview(context: string) {
	const flat = context.replace(/\s+/g, " ").trim();
	if (flat.length <= 140) return flat;
	return `${flat.slice(0, 140).trimEnd()}…`;
}

export function MemosPanel({ memos }: { memos: MemoRow[] }) {
	const [state, formAction, pending] = useActionState(createMemo, initialState);
	const formRef = useRef<HTMLFormElement>(null);
	const [rowError, setRowError] = useState<string | null>(null);
	const [pendingId, setPendingId] = useState<string | null>(null);
	const [, startRow] = useTransition();

	useEffect(() => {
		if (state.ok) formRef.current?.reset();
	}, [state]);

	function toggle(memo: MemoRow) {
		setRowError(null);
		setPendingId(memo.id);
		startRow(async () => {
			const result = await setMemoActive(memo.id, !memo.active);
			setPendingId(null);
			if (result.error) setRowError(result.error);
		});
	}

	function remove(memo: MemoRow) {
		if (!window.confirm(`Delete “${memo.title}”?`)) return;
		setRowError(null);
		setPendingId(memo.id);
		startRow(async () => {
			const result = await deleteMemo(memo.id);
			setPendingId(null);
			if (result.error) setRowError(result.error);
		});
	}

	return (
		<div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
			<form ref={formRef} action={formAction} className="flex flex-col gap-4">
				<label className="block">
					<span className="mb-1.5 block text-sm font-medium text-foreground">
						Title
					</span>
					<input
						name="title"
						required
						maxLength={160}
						className={fieldClass}
					/>
				</label>
				<label className="block">
					<span className="mb-1.5 block text-sm font-medium text-foreground">
						Kind
					</span>
					<select
						name="kind"
						defaultValue="product"
						className={fieldClass}>
						{MEMO_KINDS.map((kind) => (
							<option key={kind} value={kind}>
								{MEMO_KIND_LABELS[kind]}
							</option>
						))}
					</select>
				</label>
				<label className="block">
					<span className="mb-1.5 block text-sm font-medium text-foreground">
						Context
					</span>
					<textarea
						name="context"
						required
						maxLength={8000}
						rows={6}
						className={fieldClass}
					/>
				</label>
				{state.error ? (
					<p className="text-sm text-red-600">{state.error}</p>
				) : null}
				<div>
					<button
						type="submit"
						disabled={pending}
						className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50">
						Create memo
					</button>
				</div>
			</form>

			{rowError ? <p className="text-sm text-red-600">{rowError}</p> : null}

			{memos.length === 0 ? (
				<p className="text-sm text-zinc-500">
					No memos yet. Active memos show up in the reply box.
				</p>
			) : (
				<ul className="divide-y divide-zinc-200 border-y border-zinc-200">
					{memos.map((memo) => (
						<li key={memo.id} className="flex items-start gap-3 py-3">
							<span
								title={memo.active ? "Active" : "Inactive"}
								className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
									memo.active ? "bg-emerald-500" : "bg-red-500"
								}`}
							/>
							<div className="min-w-0 flex-1">
								<p className="text-sm font-medium text-foreground">
									{memo.title}
								</p>
								<p className="text-[12px] text-zinc-500">
									{MEMO_KIND_LABELS[memo.kind]}
								</p>
								<p className="truncate text-[13px] text-zinc-500">
									{preview(memo.context)}
								</p>
							</div>
							<div className="flex shrink-0 items-center">
								<button
									type="button"
									onClick={() => toggle(memo)}
									disabled={pendingId === memo.id}
									className="rounded-md px-2 py-1 text-[13px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50">
									{memo.active ? "Disable" : "Enable"}
								</button>
								<button
									type="button"
									aria-label={`Delete ${memo.title}`}
									onClick={() => remove(memo)}
									disabled={pendingId === memo.id}
									className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-50">
									<Trash2 className="h-4 w-4" strokeWidth={1.75} />
								</button>
							</div>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
