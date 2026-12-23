"use client";

import { useActionState, type ReactNode } from "react";
import type { DeskState } from "./actions";

const initialState: DeskState = {};

export function DeskForm({
	action,
	children,
	submitLabel,
}: {
	action: (prev: DeskState, formData: FormData) => Promise<DeskState>;
	children: ReactNode;
	submitLabel: string;
}) {
	const [state, formAction, pending] = useActionState(action, initialState);

	return (
		<form action={formAction} className="space-y-4">
			{children}
			<div className="flex items-center gap-3">
				<button
					type="submit"
					disabled={pending}
					className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-50">
					{pending ? "Saving…" : submitLabel}
				</button>
				{state.error && <p className="text-sm text-red-600">{state.error}</p>}
				{state.success && (
					<p className="text-sm text-zinc-600">{state.success}</p>
				)}
			</div>
		</form>
	);
}

export function DeskField({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<label className="block">
			<span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{label}
			</span>
			{children}
		</label>
	);
}

export const fieldClass =
	"w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400";
