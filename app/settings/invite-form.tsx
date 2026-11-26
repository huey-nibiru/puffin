"use client";

import { useActionState, useEffect, useRef } from "react";
import { inviteUser, type InviteState } from "./actions";

const initialState: InviteState = {};

export function InviteForm() {
	const [state, formAction, isPending] = useActionState(
		inviteUser,
		initialState,
	);
	const formRef = useRef<HTMLFormElement>(null);

	useEffect(() => {
		if (state.success) {
			formRef.current?.reset();
		}
	}, [state.success]);

	return (
		<form ref={formRef} action={formAction} className="space-y-3">
			<div className="flex flex-col gap-2 sm:flex-row">
				<input
					type="email"
					name="email"
					required
					placeholder="agent@store.com"
					className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400"
				/>
				<button
					type="submit"
					disabled={isPending}
					className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50">
					{isPending ? "Sending…" : "Send invite"}
				</button>
			</div>
			{state.error && <p className="text-sm text-red-600">{state.error}</p>}
			{state.success && (
				<p className="text-sm text-zinc-600">{state.success}</p>
			)}
		</form>
	);
}
