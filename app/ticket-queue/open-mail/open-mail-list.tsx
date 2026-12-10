"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Mail } from "lucide-react";
import { formatWaitingSince } from "@/app/ticket-queue/_shared/format";
import type { InboxPage, InboxParams, ThreadListItem } from "@/app/email/types";
import { assignTicketToSelf } from "../actions/assign-ticket";
import { bulkSetTicketStatus } from "../actions/bulk-ticket-actions";
import { loadOpenMailPage } from "./load-open-mail-page";
import { mailListHref, type MailListLocation } from "./open-mail-params";
import type { TicketAssignee } from "../_shared/queue-types";
import { TicketSelectionBar } from "../queue/ticket-selection-bar";

const SEEN_KEY = "nooly-mail-seen";

function readSeen(): Set<string> {
	try {
		const raw = localStorage.getItem(SEEN_KEY);
		const parsed = raw ? (JSON.parse(raw) as unknown) : [];
		return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []);
	} catch {
		return new Set();
	}
}

function writeSeen(ids: Set<string>) {
	try {
		localStorage.setItem(SEEN_KEY, JSON.stringify([...ids].slice(-500)));
	} catch {
		// Ignore storage access errors.
	}
}

function listKey(params: InboxParams, location: MailListLocation): string {
	return [
		location.queueView,
		location.assignee ?? "",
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

export function OpenMailList({
	params,
	inbox,
	location,
	assignableUsers,
	currentUserId,
}: {
	params: InboxParams;
	inbox: InboxPage;
	location: MailListLocation;
	assignableUsers: TicketAssignee[];
	currentUserId: string | null;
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

	function markThread(threadId: string, read: boolean) {
		setSeen((current) => {
			const next = new Set(current);
			if (read) next.add(threadId);
			else next.delete(threadId);
			writeSeen(next);
			return next;
		});
	}

	function toggleThread(threadId: string) {
		setCheckedIds((current) =>
			current.includes(threadId)
				? current.filter((id) => id !== threadId)
				: [...current, threadId],
		);
	}

	const [selectingAll, setSelectingAll] = useState(false);
	const [seen, setSeen] = useState<Set<string>>(() => new Set());
	const [detailed, setDetailed] = useState(true);
	const threadsRef = useRef(threads);
	const selectAllRef = useRef<() => void>(() => {});
	threadsRef.current = threads;

	useEffect(() => {
		setSeen(readSeen());
	}, []);

	useEffect(() => {
		function onSelectAll() {
			selectAllRef.current();
		}
		function onMarkRead() {
			setSeen((current) => {
				const next = new Set(current);
				for (const thread of threadsRef.current) next.add(thread.threadId);
				writeSeen(next);
				return next;
			});
		}
		function onDetailed(event: Event) {
			const detail = (event as CustomEvent<boolean>).detail;
			if (typeof detail === "boolean") setDetailed(detail);
		}
		window.addEventListener("nooly:inbox-select-all", onSelectAll);
		window.addEventListener("nooly:inbox-mark-read", onMarkRead);
		window.addEventListener("nooly:inbox-detailed", onDetailed);
		return () => {
			window.removeEventListener("nooly:inbox-select-all", onSelectAll);
			window.removeEventListener("nooly:inbox-mark-read", onMarkRead);
			window.removeEventListener("nooly:inbox-detailed", onDetailed);
		};
	}, []);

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

	selectAllRef.current = () => {
		void selectAllThreads();
	};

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
				{threads.length === 0 ? (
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
					<ul className="flex flex-col gap-2 px-2 py-2">
						{threads.map((thread) => (
							<ThreadRow
								key={thread.threadId}
								thread={thread}
								selected={params.thread === thread.threadId}
								checked={checkedIds.includes(thread.threadId)}
								unread={!seen.has(thread.threadId)}
								detailed={detailed}
								onToggle={toggleThread}
								onSeen={() => markThread(thread.threadId, true)}
								onUnread={() => markThread(thread.threadId, false)}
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
	unread,
	detailed,
	onToggle,
	onSeen,
	onUnread,
	href,
}: {
	thread: ThreadListItem;
	selected: boolean;
	checked: boolean;
	unread: boolean;
	detailed: boolean;
	onToggle: (threadId: string) => void;
	onSeen: () => void;
	onUnread: () => void;
	href: string;
}) {
	const router = useRouter();
	const [menu, setMenu] = useState(false);
	const sender = thread.fromName?.trim() || thread.fromEmail || "Unknown";
	const initial = sender.trim().charAt(0).toUpperCase() || "?";

	function act(status: "snoozed" | "closed" | "spam" | "trash") {
		setMenu(false);
		void bulkSetTicketStatus(
			thread.ticketId ? [thread.ticketId] : [],
			status,
			[thread.threadId],
		).then(() => router.refresh());
	}

	return (
		<li data-thread-id={thread.threadId} className="group relative">
			<div
				className={`flex items-start gap-2.5 rounded-2xl bg-white px-3 py-2.5 text-black shadow-[0_1px_2px_rgba(24,24,27,0.05),0_4px_12px_rgba(24,24,27,0.04)] dark:bg-black dark:text-white ${
					selected ? "ring-1 ring-black/30 dark:ring-white/50" : ""
				}`}>
				<span className="relative mt-0.5 h-8 w-8 shrink-0">
					<span
						className={`flex h-8 w-8 items-center justify-center rounded-full bg-black text-[12px] font-semibold text-white dark:bg-white dark:text-black ${
							checked ? "invisible" : "group-hover:invisible"
						}`}>
						{initial}
					</span>
					<span
						className={`absolute inset-0 flex items-center justify-center rounded-full border border-neutral-300 bg-white dark:border-neutral-600 dark:bg-black ${
							checked ? "" : "opacity-0 group-hover:opacity-100"
						}`}>
						<input
							type="checkbox"
							checked={checked}
							aria-label={`Select ${sender}`}
							onChange={() => onToggle(thread.threadId)}
							className="h-3.5 w-3.5 rounded-full border-neutral-300 accent-black dark:accent-white"
						/>
					</span>
				</span>
				<Link
					href={href}
					aria-current={selected ? "true" : undefined}
					onClick={onSeen}
					className="min-w-0 flex-1">
					<span className="flex items-center gap-1.5">
						<span className="min-w-0 truncate text-[13px] font-semibold">
							{sender}
						</span>
						<Mail className="h-3 w-3 shrink-0 text-neutral-500" aria-hidden />
						<span className="ml-auto flex shrink-0 items-center gap-1 pl-2 group-hover:pr-4">
							{unread ? (
								<span className="h-1.5 w-1.5 rounded-full bg-black dark:bg-white" />
							) : null}
							<time
								dateTime={thread.receivedAt}
								className="text-[12px] text-neutral-500"
								title={thread.receivedAt}>
								{formatWaitingSince(thread.receivedAt)}
							</time>
						</span>
					</span>
					<span className="mt-0.5 flex items-center gap-1 text-[13px]">
						<span className="min-w-0 flex-1 truncate">{thread.subject}</span>
						{thread.hasAttachments ? (
							<PaperclipIcon className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
						) : null}
					</span>
					{detailed ? (
						<span className="mt-0.5 block truncate text-[12px] text-neutral-500">
							{thread.snippet || "No preview"}
						</span>
					) : null}
				</Link>
				<div className="absolute right-2 top-2.5">
					<button
						type="button"
						aria-label="Conversation actions"
						aria-expanded={menu}
						onClick={() => setMenu((open) => !open)}
						className={`rounded-md p-0.5 text-neutral-500 hover:text-black dark:hover:text-white ${
							menu ? "opacity-100" : "opacity-0 group-hover:opacity-100"
						}`}>
						<ChevronDown className="h-3.5 w-3.5" />
					</button>
					{menu ? (
						<div className="absolute right-0 z-20 mt-1 w-40 rounded-xl bg-white p-1 text-left text-[12px] text-black shadow-lg dark:bg-black dark:text-white">
							<button
								type="button"
								className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-40"
								disabled={!thread.ticketId}
								onClick={() => {
									setMenu(false);
									if (!thread.ticketId) return;
									void assignTicketToSelf(thread.ticketId).then(() => router.refresh());
								}}>
								Assign to me
							</button>
							<button
								type="button"
								className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900"
								onClick={() => {
									setMenu(false);
									if (unread) onSeen();
									else onUnread();
								}}>
								{unread ? "Mark as read" : "Mark as unread"}
							</button>
							<button
								type="button"
								className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900"
								onClick={() => act("snoozed")}>
								Set pending
							</button>
							<button
								type="button"
								className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900"
								onClick={() => act("closed")}>
								Resolve
							</button>
							<button
								type="button"
								className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900"
								onClick={() => act("spam")}>
								Mark as spam
							</button>
							<button
								type="button"
								className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900"
								onClick={() => act("trash")}>
								Hide
							</button>
						</div>
					) : null}
				</div>
			</div>
		</li>
	);
}
