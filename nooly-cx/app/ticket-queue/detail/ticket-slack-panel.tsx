"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { listSlackChannels } from "../actions/list-slack-channels";
import { shareTicketToSlack } from "../actions/share-ticket-to-slack";
import { cn } from "../_shared/cn";
import type { SlackChannel } from "@/lib/slack/client";

const LAST_SLACK_CHANNEL_KEY = "nooly-slack-last-channel";

export function TicketSlackPanel({ ticketId }: { ticketId: string }) {
	const router = useRouter();
	const [channels, setChannels] = useState<SlackChannel[] | null>(null);
	const [query, setQuery] = useState("");
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [note, setNote] = useState("");
	const [postedTo, setPostedTo] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [needsSignIn, setNeedsSignIn] = useState(false);
	const [isPending, startTransition] = useTransition();

	useEffect(() => {
		let cancelled = false;
		setChannels(null);
		setQuery("");
		setNote("");
		setPostedTo(null);
		setError(null);
		setNeedsSignIn(false);
		startTransition(async () => {
			const result = await listSlackChannels();
			if (cancelled) return;
			if (!result.ok) {
				setError(result.error);
				setNeedsSignIn(result.code === "not_connected");
				setChannels([]);
				return;
			}
			setChannels(result.channels);
			const lastId = readLastSlackChannelId();
			const lastStillThere = result.channels.some(
				(channel) => channel.id === lastId,
			);
			setSelectedId(lastStillThere ? lastId : (result.channels[0]?.id ?? null));
		});
		return () => {
			cancelled = true;
		};
	}, [ticketId]);

	function handleSend() {
		if (isPending || !selectedId) return;
		const selected = channels?.find((channel) => channel.id === selectedId);
		if (!selected) {
			setError("Choose a Slack channel.");
			return;
		}
		setError(null);
		startTransition(async () => {
			const result = await shareTicketToSlack(
				ticketId,
				selected.id,
				selected.name,
				note,
			);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			writeLastSlackChannelId(selected.id);
			setPostedTo(result.channelName);
			router.refresh();
		});
	}

	const needle = query.trim().replace(/^#/, "").toLowerCase();
	const visible = (channels ?? []).filter(
		(channel) => !needle || channel.name.toLowerCase().includes(needle),
	);
	const loading = channels === null;
	const signInHref = `/api/slack/connect?next=${encodeURIComponent(`/main?ticket=${ticketId}`)}`;

	return (
		<div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
			<h2 className="text-base font-semibold tracking-tight text-foreground">
				Send to Slack
			</h2>
			<p className="mt-1 text-sm leading-5 text-zinc-500">
				Posts a summary to an existing channel. Customer email and the full
				message stay in Nooly.
			</p>
			{needsSignIn ? (
				<a
					href={signInHref}
					className="mt-4 inline-flex rounded-md bg-zinc-900 px-3 py-1.5 text-[13px] font-medium text-white no-underline hover:bg-zinc-800">
					Sign in with Slack
				</a>
			) : null}
			<input
				type="search"
				value={query}
				onChange={(event) => setQuery(event.target.value)}
				placeholder="Search channels"
				aria-label="Search Slack channels"
				className="mt-4 w-full rounded-md border border-zinc-200 bg-surface px-2.5 py-1.5 text-[13px] text-zinc-700 outline-none placeholder:text-zinc-400 focus:border-zinc-400"
			/>
			<ul className="mt-2 max-h-64 overflow-y-auto">
				{loading ? (
					<li className="px-1 py-2 text-[13px] text-zinc-400">Loading channels…</li>
				) : visible.length === 0 ? (
					<li className="px-1 py-2 text-[13px] text-zinc-400">
						{channels && channels.length === 0
							? needsSignIn
								? "After you sign in, channels you’re already in show up here."
								: "No Slack channels yet. Join a channel, then try again."
							: "No matching channels."}
					</li>
				) : (
					visible.map((channel) => {
						const selected = selectedId === channel.id;
						return (
							<li key={channel.id}>
								<button
									type="button"
									disabled={isPending}
									onClick={() => setSelectedId(channel.id)}
									className={cn(
										"flex w-full items-center rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-zinc-100 disabled:opacity-50",
										selected
											? "font-semibold text-foreground"
											: "text-zinc-700",
									)}>
									<span className="min-w-0 flex-1 truncate">
										#{channel.name}
										{channel.isPrivate ? (
											<span className="ml-1 text-[11px] font-normal text-zinc-400">
												private
											</span>
										) : null}
									</span>
									{selected ? <span className="text-zinc-400">✓</span> : null}
								</button>
							</li>
						);
					})
				)}
			</ul>
			<textarea
				value={note}
				onChange={(event) => setNote(event.target.value.slice(0, 500))}
				placeholder="Optional note for the team"
				rows={3}
				className="mt-3 w-full resize-none rounded-md border border-zinc-200 bg-surface px-2.5 py-2 text-[13px] text-zinc-700 outline-none placeholder:text-zinc-400 focus:border-zinc-400"
			/>
			<button
				type="button"
				disabled={isPending || !selectedId || loading}
				onClick={handleSend}
				className="mt-3 w-full rounded-md bg-zinc-900 px-3 py-2 text-[13px] font-medium text-white hover:bg-zinc-800 disabled:opacity-50">
				{postedTo ? `Posted to ${postedTo}` : isPending ? "Sending…" : "Send"}
			</button>
			{error ? <p className="mt-2 text-[13px] text-red-500">{error}</p> : null}
		</div>
	);
}

function readLastSlackChannelId(): string | null {
	try {
		return window.localStorage.getItem(LAST_SLACK_CHANNEL_KEY);
	} catch {
		return null;
	}
}

function writeLastSlackChannelId(id: string) {
	try {
		window.localStorage.setItem(LAST_SLACK_CHANNEL_KEY, id);
	} catch {
		// Ignore quota / private mode.
	}
}
