"use client";

import { useActionState } from "react";
import { addDesk, type CreateDeskState } from "@/app/desks/actions";
import { fieldClass } from "./desk-form";

const initialState: CreateDeskState = {};

export function AddDeskForm() {
	const [state, action, pending] = useActionState(addDesk, initialState);

	return (
		<form action={action} className="mt-4 rounded-xl border border-zinc-200 bg-surface p-4">
			<h3 className="text-sm font-semibold text-foreground">Add another store</h3>
			<p className="mt-1 text-sm leading-6 text-zinc-600">
				An empty desk for this account, with no Shopify shop yet. Development only.
			</p>
			<label className="mt-4 block">
				<span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					Store name
				</span>
				<input name="storeName" required className={fieldClass} />
			</label>
			{state.error && <p className="mt-3 text-sm text-red-600">{state.error}</p>}
			<button
				type="submit"
				disabled={pending}
				className="mt-4 rounded-lg bg-black px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50">
				{pending ? "Adding…" : "Add store"}
			</button>
		</form>
	);
}
