"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatWaitingSince } from "@/app/ticket-queue/_shared/format";
import { GmailThreadLink } from "@/app/ticket-queue/_shared/gmail-thread-link";
import type { InboxPage, InboxParams, ThreadListItem } from "@/app/email/types";
import { loadOpenMailPage } from "./load-open-mail-page";
import { mailListHref, type MailListLocation } from "./open-mail-params";
import type { TicketAssignee } from "../_shared/queue-types";
import { TicketSelectionBar } from "../queue/ticket-selection-bar";
import { ConnectChannelBoard } from "./connect-channel-board";

function listKey(params: InboxParams, location: MailListLocation): string {
	return [
		location.queueView,
		location.search,
		location.saved?.saved ?? "",
		location.saved?.assigned ?? "",
		location.saved?.priority ?? "",
		location.saved?.status ?? "",
		location.saved?.category ?? "",
		location.filter?.assigned_to ?? "",
		location.filter?.priority ?? "",
		location.filter?.status ?? "",
		location.filter?.category ?? "",
		params.view,
		params.q,
		params.from,
		params.status,
		params.fromDate,
		params.toDate,
		params.sort,
		params.sortBy ?? "",
		params.ticketFilter?.priority ?? "",
		params.ticketFilter?.status ?? "",
		params.ticketFilter?.category ?? "",
		params.ticketFilter?.classification ?? "",
		params.ticketFilter?.ignoreReason ?? "",
		params.ticketFilter?.attachments ?? "",
		params.ticketFilter?.order ?? "",
	].join("\u0000");
}

function PaperclipIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
			<path
				d="M6.2 8.8L9.4 5.6C10.2 4.8 11.5 4.8 12.3 5.6C13.1 6.4 13.1 7.7 12.3 8.5L8.2 12.6C6.9 13.9 4.8 13.9 3.5 12.6C2.2 11.3 2.2 9.2 3.5 7.9L7.8 3.6"
				stroke="currentColor"
				strokeWidth="1.3"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function EmptyChannelColumn({ chatHref }: { chatHref: string | null }) {
	return (
		<div className="flex h-full flex-col">
			<div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
				<svg
					viewBox="0 0 120 80"
					aria-hidden
					className="h-16 w-24 text-zinc-300">
					<rect
						x="18"
						y="28"
						width="84"
						height="40"
						rx="6"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
					/>
					<path
						d="M18 36 L60 58 L102 36"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
					/>
				</svg>
				<p className="mt-4 text-sm text-zinc-500">No open conversations</p>
			</div>
			<div className="lg:hidden">
				<ConnectChannelBoard chatHref={chatHref} />
			</div>
		</div>
	);
}

export function OpenMailList({
	params,
	inbox,
	location,
	assignableUsers,
	currentUserId,
	emptyChannel = false,
	chatHref = null,
}: {
	params: InboxParams;
	inbox: InboxPage;
	location: MailListLocation;
	assignableUsers: TicketAssignee[];
	currentUserId: string | null;
	emptyChannel?: boolean;
	chatHref?: string | null;
}) {
	const filterKey = listKey(params, location);
	const serverPageKey = [
		filterKey,
		inbox.total,
		inbox.threads
			.map((thread) => `${thread.threadId}:${thread.ticketId ?? ""}`)
			.join("\u0000"),
	].join("\u0001");
	const [seenKey, setSeenKey] = useState(serverPageKey);
	const [threads, setThreads] = useState(inbox.threads);
	const [page, setPage] = useState(1);
	const [done, setDone] = useState(inbox.threads.length >= inbox.total);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [checkedIds, setCheckedIds] = useState<string[]>([]);
	const scrollRef = useRef<HTMLDivElement>(null);
	const sentinelRef = useRef<HTMLDivElement>(null);
	const loadingRef = useRef(false);

	if (seenKey !== serverPageKey) {
		setSeenKey(serverPageKey);
		setThreads(inbox.threads);
		setPage(1);
		setDone(inbox.threads.length >= inbox.total);
		setError(null);
		setCheckedIds([]);
	}

	useEffect(() => {
		const root = scrollRef.current;
		const sentinel = sentinelRef.current;
		if (!root || !sentinel || done) return;

		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				if (loadingRef.current) return;
				loadingRef.current = true;
				setLoading(true);
				setError(null);
				const nextPage = page + 1;
				void loadOpenMailPage({ ...params, page: nextPage }, location)
					.then((result) => {
						setThreads((current) => {
							const seen = new Set(current.map((thread) => thread.threadId));
							const extra = result.threads.filter(
								(thread) => !seen.has(thread.threadId),
							);
							return extra.length === 0 ? current : [...current, ...extra];
						});
						setPage(nextPage);
						const loaded = nextPage * result.pageSize;
						if (
							result.threads.length === 0 ||
							result.threads.length < result.pageSize ||
							loaded >= result.total
						) {
							setDone(true);
						}
					})
					.catch(() => {
						setError("Couldn't load older conversations.");
					})
					.finally(() => {
						loadingRef.current = false;
						setLoading(false);
					});
			},
			{ root, rootMargin: "240px" },
		);
		observer.observe(sentinel);
		return () => observer.disconnect();
	}, [done, page, params, filterKey, location]);

	function toggleThread(threadId: string) {
		setCheckedIds((current) =>
			current.includes(threadId)
				? current.filter((id) => id !== threadId)
				: [...current, threadId],
		);
	}

	const [selectingAll, setSelectingAll] = useState(false);

	function threadIdsIn(list: typeof threads) {
		return list.map((thread) => thread.threadId);
	}

	function ticketIdsForChecked(list: typeof threads, selected: string[]) {
		const selectedSet = new Set(selected);
		return [
			...new Set(
				list.flatMap((thread) =>
					selectedSet.has(thread.threadId) && thread.ticketId
						? [thread.ticketId]
						: [],
				),
			),
		];
	}

	function openableThreadIdsForChecked(list: typeof threads, selected: string[]) {
		const selectedSet = new Set(selected);
		return list
			.filter((thread) => selectedSet.has(thread.threadId) && !thread.ticketId)
			.map((thread) => thread.threadId);
	}

	async function selectAllThreads() {
		if (selectingAll) return;
		if (done) {
			setCheckedIds(threadIdsIn(threads));
			return;
		}
		setSelectingAll(true);
		setError(null);
		try {
			let collected = threads;
			let nextPage = page;
			let finished = false;
			while (!finished) {
				nextPage += 1;
				const result = await loadOpenMailPage(
					{ ...params, page: nextPage },
					location,
				);
				const seen = new Set(collected.map((thread) => thread.threadId));
				const extra = result.threads.filter((thread) => !seen.has(thread.threadId));
				collected = extra.length === 0 ? collected : [...collected, ...extra];
				const loaded = nextPage * result.pageSize;
				finished =
					result.threads.length === 0 ||
					result.threads.length < result.pageSize ||
					loaded >= result.total;
			}
			setThreads(collected);
			setPage(nextPage);
			setDone(true);
			setCheckedIds(threadIdsIn(collected));
		} catch {
			setError("Couldn't select every conversation.");
		} finally {
			setSelectingAll(false);
		}
	}

	const loadedThreadIds = threadIdsIn(threads);
	const allSelected =
		done &&
		loadedThreadIds.length > 0 &&
		loadedThreadIds.every((id) => checkedIds.includes(id));
	const selectedTicketIds = ticketIdsForChecked(threads, checkedIds);
	const selectedOpenableThreadIds = openableThreadIdsForChecked(
		threads,
		checkedIds,
	);

	const hasFilters = Boolean(
		params.q ||
			params.from ||
			params.status ||
			params.fromDate ||
			params.toDate ||
			params.view !== "all",
	);
	const restricted = Boolean(
		location.search || location.filter || location.queueView !== "open",
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
				{emptyChannel ? (
					<EmptyChannelColumn chatHref={chatHref} />
				) : threads.length === 0 ? (
					<div className="px-4 py-10 text-center">
						<p className="text-sm font-medium text-foreground">
							{hasFilters || location.search
								? "No conversations match"
								: restricted
									? "No conversations"
									: "Inbox is empty"}
						</p>
						<p className="mt-1 text-[13px] text-zinc-500">
							{hasFilters || location.search
								? "Try a different search or filter."
								: restricted
									? "Nothing in this view yet."
									: "Ingested Gmail messages will show up here."}
						</p>
					</div>
				) : (
					<ul>
						{threads.map((thread) => (
							<ThreadRow
								key={thread.threadId}
								thread={thread}
								selected={params.thread === thread.threadId}
								checked={checkedIds.includes(thread.threadId)}
								onToggle={toggleThread}
								href={mailListHref(location, params, {
									thread: thread.threadId,
									page: 1,
								})}
							/>
						))}
					</ul>
				)}
				<div ref={sentinelRef} className="h-px" />
				{loading && (
					<p className="px-3 py-3 text-center text-[12px] text-zinc-400">
						Loading older conversations…
					</p>
				)}
				{error && (
					<p className="px-3 py-3 text-center text-[12px] text-red-600">{error}</p>
				)}
			</div>
			{checkedIds.length > 0 && (
				<TicketSelectionBar
					selectedCount={checkedIds.length}
					ticketIds={selectedTicketIds}
					openableThreadIds={selectedOpenableThreadIds}
					assignableUsers={assignableUsers}
					currentUserId={currentUserId}
					allSelected={allSelected}
					selectingAll={selectingAll}
					onSelectAll={() => void selectAllThreads()}
					onClear={() => setCheckedIds([])}
				/>
			)}
		</div>
	);
}

function ThreadRow({
	thread,
	selected,
	checked,
	onToggle,
	href,
}: {
	thread: ThreadListItem;
	selected: boolean;
	checked: boolean;
	onToggle: (threadId: string) => void;
	href: string;
}) {
	const sender = thread.fromName?.trim() || thread.fromEmail;
	const initial = sender.trim().charAt(0).toUpperCase() || "?";
	return (
		<li
			className={`flex items-stretch border-b border-zinc-100 ${
				checked || selected ? "bg-selected" : "hover:bg-zinc-50"
			}`}>
			<span className="flex w-8 shrink-0 items-center justify-center">
				<input
					type="checkbox"
					checked={checked}
					aria-label={`Select ${sender}`}
					onChange={() => onToggle(thread.threadId)}
					className="h-3.5 w-3.5 rounded border-zinc-300 accent-accent"
				/>
			</span>
			<Link
				href={href}
				aria-current={selected ? "true" : undefined}
				className="flex min-w-0 flex-1 gap-2 py-2.5 pr-2">
				<span
					aria-hidden
					className="glass-avatar mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold">
					{initial}
				</span>
				<span className="min-w-0 flex-1">
					<span className="flex items-baseline justify-between gap-2">
						<span className="min-w-0 truncate text-[13px] font-bold text-foreground">
							{sender}
						</span>
						<time
							dateTime={thread.receivedAt}
							className="shrink-0 text-[11px] text-zinc-400"
							title={thread.receivedAt}>
							{formatWaitingSince(thread.receivedAt)}
						</time>
					</span>
					<span className="mt-0.5 flex items-center gap-1">
						<span className="min-w-0 flex-1 truncate text-[13px] text-foreground">
							{thread.subject}
						</span>
						{thread.hasAttachments && (
							<>
								<PaperclipIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
								<span className="sr-only">Has attachments</span>
							</>
						)}
					</span>
					<span className="mt-0.5 block truncate text-[12px] text-zinc-500">
						{thread.snippet || "No preview"}
					</span>
				</span>
			</Link>
			<GmailThreadLink
				threadId={thread.threadId}
				className="mr-1 mt-1.5 self-start"
			/>
		</li>
	);
}
