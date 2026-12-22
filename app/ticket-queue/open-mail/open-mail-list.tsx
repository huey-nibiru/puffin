"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Mail } from "lucide-react";
import { formatWaitingSince } from "@/app/ticket-queue/_shared/format";
import type { InboxPage, InboxParams, ThreadListItem } from "@/app/email/types";
import { loadOpenMailPage } from "./load-open-mail-page";
import { useInboxUi } from "./inbox-ui-context";
import { mailListHref, type MailListLocation } from "./open-mail-params";
import { emptyListTitle } from "@/lib/conversations/inbox-ui";
import { STATUS_LABELS } from "@/app/email/params";
import { applyConversationStatus } from "../actions/bulk-ticket-actions";
import { assignTicketToSelf } from "../actions/assign-ticket";
import type { TicketAssignee } from "../_shared/queue-types";
import { TicketSelectionBar } from "../queue/ticket-selection-bar";
import { stayOnCurrentQueue } from "../detail/ticket-status-menu";
import {
	THREADS_FILED_EVENT,
	notifyThreadsFiled,
	statusLeavesQueue,
	type ThreadsFiledDetail,
} from "./filed-threads";
import { ConnectChannelBoard } from "./connect-channel-board";

function listKey(params: InboxParams, location: MailListLocation): string {
	return [
		location.queueView,
		location.channel ?? "",
		location.inboxId ?? "",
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
		params.filters,
		location.unscoped ? "all" : "",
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

function EmptyChannelColumn() {
	const ui = useInboxUi();
	return (
		<div className="flex h-full flex-col">
			<div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
				<MailboxArt />
				<p className="mt-4 text-[13px] text-zinc-500">{emptyListTitle(ui.status)}</p>
			</div>
			<div className="lg:hidden">
				<ConnectChannelBoard />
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
}: {
	params: InboxParams;
	inbox: InboxPage;
	location: MailListLocation;
	assignableUsers: TicketAssignee[];
	currentUserId: string | null;
	emptyChannel?: boolean;
}) {
	const filterKey = listKey(params, location);
	const serverSignature = [
		inbox.total,
		inbox.threads
			.map((thread) => `${thread.threadId}:${thread.ticketId ?? ""}`)
			.join("\u0000"),
	].join("\u0001");
	const serverPageKey = inbox.threads.map((thread) => thread.threadId).join("\0");
	const [seenFilter, setSeenFilter] = useState(filterKey);
	const [seenServer, setSeenServer] = useState(serverSignature);
	const [seenPage, setSeenPage] = useState(serverPageKey);
	const [threads, setThreads] = useState(inbox.threads);
	const [page, setPage] = useState(1);
	const [done, setDone] = useState(inbox.threads.length >= inbox.total);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [checkedIds, setCheckedIds] = useState<string[]>([]);
	const scrollRef = useRef<HTMLDivElement>(null);
	const sentinelRef = useRef<HTMLDivElement>(null);
	const loadingRef = useRef(false);
	const ui = useInboxUi();

	if (seenFilter !== filterKey) {
		setSeenFilter(filterKey);
		setSeenServer(serverSignature);
		setSeenPage(serverPageKey);
		setThreads(inbox.threads);
		setPage(1);
		setDone(inbox.threads.length >= inbox.total);
		setError(null);
		setCheckedIds([]);
	} else if (seenServer !== serverSignature) {
		setSeenServer(serverSignature);
		setSeenPage(serverPageKey);
		const previousPage = new Set(seenPage.split("\0").filter(Boolean));
		const fresh = new Map(inbox.threads.map((thread) => [thread.threadId, thread]));
		// Drop rows the server took off the first page. Keep only threads loaded by scrolling.
		const kept = threads.filter(
			(thread) => !fresh.has(thread.threadId) && !previousPage.has(thread.threadId),
		);
		const next = [...inbox.threads, ...kept];
		setThreads(next);
		setDone(next.length >= inbox.total);
	}

	const threadSignature = threads.map((thread) => thread.threadId).join("\u0000");
	useEffect(() => {
		ui.setThreads(
			threads.map((thread) => ({
				threadId: thread.threadId,
				ticketId: thread.ticketId,
				href: mailListHref(location, params, { thread: thread.threadId, page: 1 }),
			})),
		);
		// Publish the loaded rows for keyboard navigation. `threads` is read from this render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [threadSignature, ui.setThreads]);

	const locationRef = useRef(location);
	locationRef.current = location;

	useEffect(() => {
		function onSelectAll() {
			void selectAllThreads();
		}
		function onClear() {
			setCheckedIds([]);
		}
		function onFiled(event: Event) {
			const detail = (event as CustomEvent<ThreadsFiledDetail>).detail;
			if (!detail?.threadIds?.length || !detail.status) return;
			if (!statusLeavesQueue(locationRef.current, detail.status)) return;
			const gone = new Set(detail.threadIds);
			setThreads((current) => current.filter((thread) => !gone.has(thread.threadId)));
			setCheckedIds((current) => current.filter((id) => !gone.has(id)));
		}
		window.addEventListener("puffin:inbox-select-all", onSelectAll);
		window.addEventListener("puffin:inbox-clear", onClear);
		window.addEventListener(THREADS_FILED_EVENT, onFiled);
		return () => {
			window.removeEventListener("puffin:inbox-select-all", onSelectAll);
			window.removeEventListener("puffin:inbox-clear", onClear);
			window.removeEventListener(THREADS_FILED_EVENT, onFiled);
		};
	});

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
			<div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto">
				{emptyChannel ? (
					<EmptyChannelColumn />
				) : threads.length === 0 ? (
					<div className="flex h-full flex-col items-center justify-center px-6 text-center">
						<MailboxArt />
						<p className="mt-4 text-[13px] font-medium text-zinc-700">
							{hasFilters || location.search
								? "No conversations match"
								: emptyListTitle(ui.status)}
						</p>
						<p className="mt-1 text-[12px] text-zinc-500">
							{hasFilters || location.search
								? "Try a different search or filter."
								: restricted
									? "Nothing in this view yet."
									: "New email will show up here."}
						</p>
					</div>
				) : (
					<ul>
						{groupedThreads(threads, ui.display.groupBy).map((group) => (
							<li key={group.key}>
								{group.label ? (
									<p className="px-3 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
										{group.label}
										<span className="ml-1">{group.threads.length}</span>
									</p>
								) : null}
								<ul className="flex flex-col gap-2 px-2 py-2">
									{group.threads.map((thread) => (
										<ThreadRow
											key={thread.threadId}
											thread={thread}
											location={location}
											selected={params.thread === thread.threadId || ui.cursorThreadId === thread.threadId}
											checked={checkedIds.includes(thread.threadId)}
											onToggle={toggleThread}
											detailed={ui.display.rows === "detailed"}
											showTicket={ui.display.showTicket}
											showReason={ui.display.showReason}
											showLabels={ui.display.showLabels}
											unread={ui.isUnread(thread.threadId)}
											href={mailListHref(location, params, {
												thread: thread.threadId,
												page: 1,
											})}
										/>
									))}
								</ul>
							</li>
						))}
					</ul>
				)}
				<div className="pointer-events-none sticky bottom-0 h-8 bg-gradient-to-b from-transparent to-surface-muted" />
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
					selectedThreadIds={checkedIds}
					location={location}
					assignableUsers={assignableUsers}
					currentUserId={currentUserId}
					allSelected={allSelected}
					selectingAll={selectingAll}
					onSelectAll={() => void selectAllThreads()}
					onClear={() => setCheckedIds([])}
					onKeepTicketIds={(failedTicketIds) => {
						const failed = new Set(failedTicketIds);
						setCheckedIds(
							threads
								.filter(
									(thread) =>
										thread.ticketId && failed.has(thread.ticketId),
								)
								.map((thread) => thread.threadId),
						);
					}}
				/>
			)}
		</div>
	);
}

function groupedThreads(threads: ThreadListItem[], groupBy: "none" | "customer") {
	if (groupBy !== "customer") return [{ key: "all", label: "", threads }];
	const groups = new Map<string, ThreadListItem[]>();
	for (const thread of threads) {
		const label = thread.fromName?.trim() || thread.fromEmail || "Unknown";
		const current = groups.get(label) ?? [];
		current.push(thread);
		groups.set(label, current);
	}
	return [...groups.entries()].map(([label, group]) => ({
		key: label,
		label,
		threads: group,
	}));
}

function MailboxArt() {
	return (
		<svg viewBox="0 0 120 80" aria-hidden className="h-16 w-24 text-zinc-300">
			<rect x="18" y="28" width="84" height="40" rx="6" fill="none" stroke="currentColor" strokeWidth="2" />
			<path d="M18 36 L60 58 L102 36" fill="none" stroke="currentColor" strokeWidth="2" />
		</svg>
	);
}

function ThreadRow({
	thread,
	location,
	selected,
	checked,
	onToggle,
	href,
	detailed,
	showTicket,
	showReason,
	showLabels,
	unread,
}: {
	thread: ThreadListItem;
	location: MailListLocation;
	selected: boolean;
	checked: boolean;
	onToggle: (threadId: string) => void;
	href: string;
	detailed: boolean;
	showTicket: boolean;
	showReason: boolean;
	showLabels: boolean;
	unread: boolean;
}) {
	const ui = useInboxUi();
	const router = useRouter();
	const [menu, setMenu] = useState(false);
	const sender = thread.fromName?.trim() || thread.fromEmail || "Unknown";
	const initial = sender.slice(0, 1).toUpperCase();
	const reason =
		thread.classificationStatus !== "unclassified"
			? STATUS_LABELS[thread.classificationStatus]
			: null;

	function act(status: "snoozed" | "closed" | "spam" | "trash") {
		setMenu(false);
		void applyConversationStatus(status, {
			ticketId: thread.ticketId,
			gmailThreadId: thread.threadId,
		}).then((result) => {
			if (!result.ok) return;
			if (statusLeavesQueue(location, status)) {
				notifyThreadsFiled(status, [thread.threadId]);
				stayOnCurrentQueue(router, [thread.threadId]);
				return;
			}
			router.refresh();
		});
	}

	return (
		<li data-thread-id={thread.threadId} className="group relative">
			<div
				className={`bw flex items-start gap-2.5 rounded-2xl bg-surface px-3 py-2.5 text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06),0_4px_12px_rgba(0,0,0,0.05)] ${
					selected ? "ring-1 ring-foreground" : ""
				}`}>
				<span className="relative mt-0.5 h-8 w-8 shrink-0">
					<span
						className={`flex h-8 w-8 items-center justify-center rounded-full bg-foreground text-[12px] font-semibold text-background ${
							checked ? "invisible" : "group-hover:invisible"
						}`}>
						{initial}
					</span>
					<span
						className={`absolute inset-0 flex items-center justify-center rounded-full border border-zinc-300 bg-surface ${
							checked ? "" : "opacity-0 group-hover:opacity-100"
						}`}>
						<input
							type="checkbox"
							checked={checked}
							aria-label={`Select ${sender}`}
							onChange={() => onToggle(thread.threadId)}
							className="h-3.5 w-3.5 rounded-full border-zinc-300"
						/>
					</span>
				</span>
				<Link href={href} aria-current={selected ? "true" : undefined} className="min-w-0 flex-1">
					<span className="flex items-center gap-1.5">
						<span className="min-w-0 truncate text-[13px] font-semibold text-foreground">{sender}</span>
						<Mail className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden />
						<span className="ml-auto flex shrink-0 items-center gap-1 pl-2 group-hover:pr-4">
							{unread ? <span className="h-1.5 w-1.5 rounded-full bg-foreground" aria-label="Unread" /> : null}
							<time dateTime={thread.receivedAt} className="text-[12px] text-zinc-400" title={thread.receivedAt}>
								{formatWaitingSince(thread.receivedAt)}
							</time>
						</span>
					</span>
					{detailed ? (
						<>
							<span className="mt-0.5 flex items-center gap-1 text-[13px] text-foreground">
								<span className="min-w-0 flex-1 truncate">{thread.subject}</span>
								{thread.hasAttachments ? <PaperclipIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" /> : null}
							</span>
							<span className="mt-0.5 block truncate text-[12px] text-zinc-500">{thread.snippet || "No preview"}</span>
							{showTicket || showReason || showLabels ? (
								<span className="mt-1.5 flex flex-wrap gap-1">
									{showTicket && thread.ticketId ? (
										<span className="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600">
											#{thread.ticketId.slice(0, 4)}
										</span>
									) : null}
									{showReason && reason ? (
										<span className="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600">{reason}</span>
									) : null}
									{showLabels && thread.hasAttachments ? (
										<span className="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600">Attachment</span>
									) : null}
								</span>
							) : null}
						</>
					) : (
						<span className="mt-0.5 block truncate text-[12px] text-zinc-500">{thread.subject}</span>
					)}
				</Link>
				<div className="absolute right-2 top-2.5">
					<button
						type="button"
						aria-label="Conversation actions"
						aria-expanded={menu}
						onClick={() => setMenu((open) => !open)}
						className={`rounded-md p-0.5 text-zinc-400 hover:text-foreground ${
							menu ? "opacity-100" : "opacity-0 group-hover:opacity-100"
						}`}>
						<ChevronDown className="h-3.5 w-3.5" />
					</button>
					{menu ? (
						<div className="absolute right-0 z-20 mt-1 w-40 rounded-xl bg-surface p-1 text-left text-[12px] text-foreground shadow-lg">
							<button type="button" className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-zinc-100 disabled:opacity-40" disabled={!thread.ticketId} onClick={() => { setMenu(false); if (thread.ticketId) void assignTicketToSelf(thread.ticketId).then(() => router.refresh()); }}>
								Assign to me
							</button>
							<button type="button" className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-zinc-100" onClick={() => { setMenu(false); if (unread) ui.markSeen(thread.threadId); else ui.markUnread(thread.threadId); }}>
								{unread ? "Mark as read" : "Mark as unread"}
							</button>
							<button type="button" className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-zinc-100" onClick={() => act("snoozed")}>Set pending</button>
							<button type="button" className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-zinc-100" onClick={() => act("closed")}>Resolve</button>
							<button type="button" className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-zinc-100" onClick={() => act("spam")}>Mark as spam</button>
							<button type="button" className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-zinc-100" onClick={() => act("trash")}>Hide</button>
						</div>
					) : null}
				</div>
			</div>
		</li>
	);
}
