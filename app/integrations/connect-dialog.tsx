"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import type { FormEvent } from "react";
import { CloseIcon } from "@/app/ticket-queue/_shared/icons";
import type { IntegrationCardModel } from "./cards";
import {
	removeIntegrationCredential,
	saveIntegrationCredential,
} from "./connect-actions";
import { disconnectSlack } from "./slack-actions";

const SLACK_SIGN_IN = "/api/slack/connect?next=%2Fintegrations%3Fapp%3Dslack";
const GMAIL_CONNECT = "/api/gmail/connect?next=%2Fintegrations%3Fapp%3Dgmail";

export function ConnectDialog({
	card,
	onClose,
	onSaved,
	onRemoved,
}: {
	card: IntegrationCardModel;
	onClose: () => void;
	onSaved: (id: string) => void;
	onRemoved: (id: string, connected: boolean) => void;
}) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	const ignoreCloseRef = useRef(false);
	const titleId = useId();
	const fieldId = useId();
	const [secret, setSecret] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [pending, startTransition] = useTransition();

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		if (!dialog.open) dialog.showModal();
		return () => {
			ignoreCloseRef.current = true;
			if (dialog.open) dialog.close();
			ignoreCloseRef.current = false;
		};
	}, []);

	const slack = card.slack;
	const gmail = card.gmail;
	const showOAuthDisconnect = Boolean(slack?.oauthConnected);
	const showCredentialDisconnect =
		card.credentialStored && (!gmail || gmail.canReconnect);
	const disconnectLabel =
		showOAuthDisconnect && showCredentialDisconnect
			? "Disconnect Slack"
			: "Disconnect";

	function close() {
		const dialog = dialogRef.current;
		ignoreCloseRef.current = true;
		if (dialog?.open) dialog.close();
		ignoreCloseRef.current = false;
		onClose();
	}

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (pending) return;
		const value = secret.trim();
		if (!value) return;
		setError(null);
		startTransition(async () => {
			const result = await saveIntegrationCredential(card.credential.key, value);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setSecret("");
			onSaved(card.id);
			onClose();
		});
	}

	function handleRemove() {
		if (pending || !card.credentialStored) return;
		setError(null);
		startTransition(async () => {
			const result = await removeIntegrationCredential(card.credential.key);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setSecret("");
			onRemoved(card.id, card.remainsConnected);
			onClose();
		});
	}

	return createPortal(
		<dialog
			ref={dialogRef}
			id="integration-connect-dialog"
			aria-labelledby={titleId}
			onClose={() => {
				if (ignoreCloseRef.current) return;
				onClose();
			}}
			onClick={(event) => {
				if (event.target === event.currentTarget) event.currentTarget.close();
			}}
			style={{
				position: "fixed",
				top: "50%",
				right: "auto",
				bottom: "auto",
				left: "50%",
				transform: "translate(-50%, -50%)",
				margin: 0,
				height: "fit-content",
			}}
			className="settings-ui z-50 max-h-[calc(100vh-2rem)] w-[min(420px,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-zinc-200 bg-surface p-0 text-foreground shadow-2xl backdrop:bg-zinc-950/40">
			<form onSubmit={handleSubmit}>
				<div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4">
					<div>
						<h2
							id={titleId}
							className="text-[15px] font-semibold tracking-tight text-foreground">
							{card.title}
						</h2>
						<p className="mt-1 text-sm leading-5 text-zinc-500">
							{gmail
								? `Reconnect ${gmail.mailbox} after a Google password change.`
								: slack?.oauthConnected
									? "Save a bot token, or keep the Slack sign-in that is already connected."
									: card.connected
										? "Update the saved credential, or disconnect it."
										: "Save the credential this app uses."}
						</p>
					</div>
					<button
						type="button"
						aria-label="Close"
						onClick={close}
						className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-foreground">
						<CloseIcon className="h-3.5 w-3.5" />
					</button>
				</div>
				<div className="space-y-3 px-5 py-4">
					{slack?.oauthConnected && (
						<p className="text-sm text-foreground">
							Signed in{slack.teamName ? ` to ${slack.teamName}` : ""}. Slack
							stays connected without a bot token.
						</p>
					)}
					{slack?.tokenConfigured && (
						<p className="text-sm text-zinc-500">
							{slack.tokenStored
								? "A bot token is already saved."
								: "A bot token is set on the server."}
						</p>
					)}
					{!slack && !gmail && card.statusNote && (
						<p className="text-sm text-zinc-500">{card.statusNote}</p>
					)}
					{gmail && (
						<div className="space-y-3">
							<p className="text-sm text-foreground">
								{gmail.connected
									? `${gmail.mailbox} is connected. New mail follows, and replies send from this mailbox.`
									: "Authorize Gmail so Puffin can read this mailbox and send replies from it. No forwarding or DNS. The mailbox loads in batches after you connect."}
							</p>
							{card.statusNote && (
								<p className="text-sm text-zinc-500">{card.statusNote}</p>
							)}
							{gmail.canReconnect ? (
								<a
									href={GMAIL_CONNECT}
									className="glass-button inline-flex rounded-md px-3 py-1.5 text-sm font-medium no-underline transition-colors">
									{gmail.connected ? "Reconnect" : "Authorize Gmail"}
								</a>
							) : (
								<p className="text-sm text-zinc-500">
									An admin reconnects Gmail from this page.
								</p>
							)}
						</div>
					)}
					{!gmail && (
					<label className="block" htmlFor={fieldId}>
						<span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							{card.credential.label}
						</span>
						<input
							id={fieldId}
							type="password"
							value={secret}
							onChange={(event) => setSecret(event.target.value)}
							autoComplete="off"
							spellCheck={false}
							maxLength={4000}
							autoFocus
							className="w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400"
						/>
						<span className="mt-1.5 block text-sm text-zinc-500">
							{card.credential.hint}
						</span>
					</label>
					)}
					{slack && !slack.oauthConnected && slack.oauthReady && (
						<a
							href={SLACK_SIGN_IN}
							className="glass-button inline-flex rounded-md px-3 py-1.5 text-sm font-medium no-underline transition-colors">
							Sign in with Slack
						</a>
					)}
					{slack && !slack.oauthConnected && !slack.oauthReady && (
						<p className="text-sm text-zinc-500">
							Add the Slack app client id and secret before agents can sign in.
						</p>
					)}
					{error && (
						<p role="alert" className="text-sm text-red-700">
							{error}
						</p>
					)}
				</div>
				<div className="flex items-center justify-between gap-2 border-t border-zinc-200 px-5 py-3">
					<div className="flex flex-wrap items-center gap-2">
						{showOAuthDisconnect && (
							<button
								type="submit"
								form="slack-disconnect-form"
								disabled={pending}
								aria-label="Disconnect Slack"
								className="glass-button inline-flex rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-60">
								{disconnectLabel}
							</button>
						)}
						{showCredentialDisconnect && (
							<button
								type="button"
								onClick={handleRemove}
								disabled={pending}
								aria-label={
									showOAuthDisconnect
										? "Remove Slack bot token"
										: `Disconnect ${card.title}`
								}
								className="glass-button inline-flex rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-60">
								{showOAuthDisconnect ? "Remove bot token" : "Disconnect"}
							</button>
						)}
					</div>
					<div className="flex items-center gap-2">
						<button
							type="button"
							onClick={close}
							className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100">
							Cancel
						</button>
						{!gmail && (
							<button
								type="submit"
								disabled={pending || !secret.trim()}
								className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60">
								{pending ? "Saving…" : "Save"}
							</button>
						)}
					</div>
				</div>
			</form>
			{showOAuthDisconnect && (
				<form id="slack-disconnect-form" action={disconnectSlack} />
			)}
		</dialog>,
		document.body,
	);
}
