"use client";

import { signOut } from "next-auth/react";
import { useActionState, useState } from "react";
import { fieldClass } from "./desk-form";
import {
	confirmAccountDeletion,
	sendAccountDeletionCode,
	type DeleteAccountState,
} from "./delete-account-actions";

const initialState: DeleteAccountState = {};

export function DeleteAccountForm({
	accountName,
	email,
	codePending,
}: {
	accountName: string;
	email: string;
	codePending: boolean;
}) {
	const [sendState, sendAction, sendPending] = useActionState(
		sendAccountDeletionCode,
		initialState,
	);
	const [confirmState, confirmAction, confirmPending] = useActionState(
		leaveAfterDeletion,
		initialState,
	);
	const [showCode, setShowCode] = useState(codePending);
	if (!showCode && (codePending || sendState.sent)) {
		setShowCode(true);
	}

	return (
		<section className="mt-8 rounded-xl border border-red-200 bg-surface p-4">
			<h3 className="text-sm font-semibold text-red-700">Delete account</h3>
			<p className="mt-1 text-sm leading-6 text-zinc-600">
				This permanently deletes {accountName}: tickets, inboxes, and every
				agent&apos;s access to this desk. Only an administrator can do this.
				A confirmation code is emailed to {email}.
			</p>
			<form action={sendAction} className="mt-4">
				<button
					type="submit"
					disabled={sendPending}
					className="rounded-lg border border-red-200 bg-surface px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50">
					{sendPending ? "Sending…" : "Email me a confirmation code"}
				</button>
				{sendState.error && (
					<p className="mt-2 text-sm text-red-600">{sendState.error}</p>
				)}
				{sendState.sent && (
					<p className="mt-2 text-sm text-zinc-600">
						A code is on its way to {email}. It expires in 20 minutes.
					</p>
				)}
			</form>
			{showCode && (
				<form action={confirmAction} className="mt-4 space-y-3">
					<label className="block">
						<span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							Confirmation code
						</span>
						<input
							name="code"
							inputMode="numeric"
							autoComplete="one-time-code"
							required
							minLength={6}
							maxLength={7}
							pattern="[0-9 ]{6,7}"
							placeholder="6-digit code"
							className={fieldClass}
						/>
					</label>
					<button
						type="submit"
						disabled={confirmPending}
						className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50">
						{confirmPending ? "Deleting…" : "Delete account"}
					</button>
					{confirmState.error && (
						<p className="text-sm text-red-600">{confirmState.error}</p>
					)}
				</form>
			)}
		</section>
	);
}

/** Hard load so the deleted desk is not left on screen. */
async function leaveAfterDeletion(
	prev: DeleteAccountState,
	formData: FormData,
): Promise<DeleteAccountState> {
	const result = await confirmAccountDeletion(prev, formData);
	if (!result.deleted || !result.home) return result;
	if (result.signedOut) {
		await signOut({ redirectTo: result.home });
		return result;
	}
	window.location.replace(result.home);
	return result;
}
