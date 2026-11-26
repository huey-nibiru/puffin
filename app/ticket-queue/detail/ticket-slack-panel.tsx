"use client";

import {
	useEffect,
	useMemo,
	useRef,
	useState,
	useTransition,
	type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { listSlackChannels } from "../actions/list-slack-channels";
import { listSlackUsers } from "../actions/list-slack-users";
import { shareTicketToSlack } from "../actions/share-ticket-to-slack";
import { cn } from "../_shared/cn";
import { formatInitials } from "../_shared/format";
import type { SlackChannel, SlackUser } from "@/lib/slack/client";

const LAST_SLACK_CHANNEL_KEY = "puffin-slack-last-channel";
const MAX_NOTE_CHARS = 500;
const MAX_SUGGESTIONS = 8;

export function TicketSlackPanel({ ticketId }: { ticketId: string }) {
	const router = useRouter();
	const noteRef = useRef<HTMLTextAreaElement>(null);
	const [channels, setChannels] = useState<SlackChannel[] | null>(null);
	const [people, setPeople] = useState<SlackUser[] | null>(null);
	const [peopleError, setPeopleError] = useState<string | null>(null);
	const [peopleNeedSignIn, setPeopleNeedSignIn] = useState(false);
	const [peopleNeedToken, setPeopleNeedToken] = useState(false);
	const [query, setQuery] = useState("");
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [note, setNote] = useState("");
	const [mention, setMention] = useState<MentionQuery | null>(null);
	const [mentionIndex, setMentionIndex] = useState(0);
	const [postedTo, setPostedTo] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [needsSignIn, setNeedsSignIn] = useState(false);
	const [isPending, startTransition] = useTransition();

	useEffect(() => {
		let cancelled = false;
		setChannels(null);
		setPeople(null);
		setPeopleError(null);
		setPeopleNeedSignIn(false);
		setPeopleNeedToken(false);
		setQuery("");
		setNote("");
		setMention(null);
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
		void listSlackUsers().then((result) => {
			if (cancelled) return;
			if (!result.ok) {
				setPeople([]);
				setPeopleError(result.error);
				setPeopleNeedSignIn(result.code === "not_connected");
				setPeopleNeedToken(result.code === "missing_scope");
				return;
			}
			setPeople(result.users);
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
			setNote("");
			setMention(null);
			setPostedTo(result.channelName);
			router.refresh();
		});
	}

	const suggestions = useMemo(() => {
		if (!mention || !people) return [];
		const needle = mention.query.toLowerCase();
		return people
			.filter((person) => {
				if (!needle) return true;
				return (
					person.handle.toLowerCase().includes(needle) ||
					person.displayName.toLowerCase().includes(needle)
				);
			})
			.slice(0, MAX_SUGGESTIONS);
	}, [mention, people]);

	useEffect(() => {
		setMentionIndex(0);
	}, [mention?.query, mention?.start]);

	function syncMention(value: string, cursor: number) {
		setMention(readMentionQuery(value, cursor));
	}

	function insertMention(person: SlackUser) {
		if (!mention) return;
		const cursor = noteRef.current?.selectionStart ?? note.length;
		const insertion = `@${person.handle} `;
		const next = `${note.slice(0, mention.start)}${insertion}${note.slice(cursor)}`;
		if (next.length > MAX_NOTE_CHARS) return;
		const caret = mention.start + insertion.length;
		setNote(next);
		setMention(null);
		window.setTimeout(() => {
			const field = noteRef.current;
			if (!field) return;
			field.focus();
			field.setSelectionRange(caret, caret);
		}, 0);
	}

	function handleNoteKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (!mention) return;
		if (suggestions.length === 0) {
			if (event.key === "Escape") setMention(null);
			return;
		}
		const active = Math.min(mentionIndex, suggestions.length - 1);
		if (event.key === "ArrowDown") {
			event.preventDefault();
			setMentionIndex((active + 1) % suggestions.length);
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			setMentionIndex((active - 1 + suggestions.length) % suggestions.length);
		} else if (event.key === "Enter" || event.key === "Tab") {
			event.preventDefault();
			const person = suggestions[active];
			if (person) insertMention(person);
		} else if (event.key === "Escape") {
			event.preventDefault();
			setMention(null);
		}
	}

	const needle = query.trim().replace(/^#/, "").toLowerCase();
	const visible = (channels ?? []).filter(
		(channel) => !needle || channel.name.toLowerCase().includes(needle),
	);
	const loading = channels === null;
	const signInHref = `/api/slack/connect?next=${encodeURIComponent(`/main?ticket=${ticketId}`)}`;
	const activeMention = Math.min(
		mentionIndex,
		Math.max(suggestions.length - 1, 0),
	);

	return (
		<div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
			<h2 className="text-base font-semibold tracking-tight text-foreground">
				Send to Slack
			</h2>
			<p className="mt-1 text-sm leading-5 text-zinc-500">
				Posts a summary to an existing channel. Customer email and the full
				message stay in puffin.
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
					<li className="px-1 py-2 text-[13px] text-zinc-400">
						Loading channels…
					</li>
				) : visible.length === 0 ? (
					<li className="px-1 py-2 text-[13px] text-zinc-400">
						{channels && channels.length === 0
							? needsSignIn
								? "After you sign in, channels you’re already in show up here."
								: "No Slack channels are visible to the bot yet."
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
			{mention ? (
				<ul
					id="slack-mention-list"
					role="listbox"
					aria-label="Tag a Slack teammate"
					className="mt-3 max-h-44 overflow-y-auto rounded-md border border-zinc-200 bg-surface py-1">
					{people === null ? (
						<li className="px-2.5 py-1.5 text-[13px] text-zinc-400">
							Loading people…
						</li>
					) : suggestions.length === 0 ? (
						<li className="px-2.5 py-1.5 text-[13px] text-zinc-400">
							{peopleError ?? "No matching people."}
							{peopleNeedSignIn ? (
								<a
									href={signInHref}
									className="mt-1 block font-medium text-zinc-700 no-underline hover:underline">
									Sign in again
								</a>
							) : null}
							{peopleNeedToken ? (
								<a
									href="/settings"
									className="mt-1 block font-medium text-zinc-700 no-underline hover:underline">
									Update the bot token
								</a>
							) : null}
						</li>
					) : (
						suggestions.map((person, index) => {
							const active = index === activeMention;
							return (
								<li key={person.id}>
									<button
										type="button"
										id={`slack-mention-${person.id}`}
										role="option"
										aria-selected={active}
										onMouseDown={(event) => {
											event.preventDefault();
											insertMention(person);
										}}
										className={cn(
											"flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[13px]",
											active
												? "bg-zinc-100 font-medium text-foreground"
												: "text-zinc-700",
										)}>
										<span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-[9px] font-semibold text-white">
											{formatInitials(person.displayName)}
										</span>
										<span className="min-w-0 flex-1 truncate">
											{person.displayName}
											{person.displayName.toLowerCase() !==
											person.handle.toLowerCase() ? (
												<span className="ml-1 font-normal text-zinc-400">
													@{person.handle}
												</span>
											) : null}
										</span>
									</button>
								</li>
							);
						})
					)}
				</ul>
			) : null}
			<textarea
				ref={noteRef}
				value={note}
				onChange={(event) => {
					const value = event.target.value.slice(0, MAX_NOTE_CHARS);
					setNote(value);
					syncMention(value, event.target.selectionStart);
				}}
				onSelect={(event) => {
					const field = event.currentTarget;
					syncMention(field.value, field.selectionStart);
				}}
				onKeyDown={handleNoteKeyDown}
				placeholder="Optional note. Type @ to tag someone"
				rows={3}
				aria-autocomplete="list"
				aria-controls={mention ? "slack-mention-list" : undefined}
				aria-expanded={mention ? true : undefined}
				aria-activedescendant={
					mention && suggestions[activeMention]
						? `slack-mention-${suggestions[activeMention].id}`
						: undefined
				}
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

type MentionQuery = { start: number; query: string };

function readMentionQuery(value: string, cursor: number): MentionQuery | null {
	const before = value.slice(0, cursor);
	const match = before.match(/(?:^|[\s([{])@([a-z0-9._-]*)$/i);
	if (!match) return null;
	const query = match[1] ?? "";
	return { start: cursor - query.length - 1, query };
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
