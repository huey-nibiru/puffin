"use client";

import { disconnectGmailInbox } from "./inbox-actions";

export function DisconnectInboxButton({ email }: { email: string }) {
	return (
		<form
			action={disconnectGmailInbox}
			onSubmit={(event) => {
				if (!window.confirm(`Log out of ${email}?`)) event.preventDefault();
			}}>
			<button
				type="submit"
				className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-foreground hover:bg-zinc-50">
				Log out
			</button>
		</form>
	);
}
