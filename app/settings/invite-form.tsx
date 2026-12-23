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
			<div className="flex flex-col gap-2">
				<input
					type="email"
					name="email"
					required
					placeholder="agent@store.com"
					autoComplete="off"
					className="min-w-0 rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400"
				/>
				<input
					type="password"
					name="password"
					autoComplete="new-password"
					placeholder="Password, optional"
					className="min-w-0 rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400"
				/>
				<p className="text-xs text-zinc-500">
					Leave the password blank and they sign in with Google. With a
					password, they can use either.
				</p>
				<button
					type="submit"
					disabled={isPending}
					className="w-fit rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-50">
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
