"use client";

import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
	useSyncExternalStore,
	type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { applyConversationStatus } from "@/app/ticket-queue/actions/bulk-ticket-actions";
import { notifyThreadsFiled } from "@/app/ticket-queue/open-mail/filed-threads";
import {
	DEFAULT_INBOX_DISPLAY,
	parseInboxDisplay,
	reduceInboxKey,
	type InboxDisplay,
	type InboxStatusId,
	type InboxTab,
} from "@/lib/conversations/inbox-ui";

const DISPLAY_KEY = "puffin-inbox-display";
const SEEN_KEY = "puffin-inbox-seen";

export type InboxNavThread = {
	threadId: string;
	ticketId: string | null;
	href: string;
};

type InboxUiValue = {
	display: InboxDisplay;
	setDisplay: (patch: Partial<InboxDisplay>) => void;
	status: InboxStatusId;
	tab: InboxTab;
	tabHrefs: Record<InboxTab, string>;
	statusHrefs: Record<InboxStatusId, string>;
	total: number;
	selectedThreadId: string;
	cursorThreadId: string;
	threads: InboxNavThread[];
	setThreads: (threads: InboxNavThread[]) => void;
	isUnread: (threadId: string) => boolean;
	markSeen: (threadId: string) => void;
	markUnread: (threadId: string) => void;
	markAllSeen: () => void;
};

const InboxUiContext = createContext<InboxUiValue | null>(null);

function readDisplay(): InboxDisplay {
	try {
		const raw = localStorage.getItem(DISPLAY_KEY);
		return parseInboxDisplay(raw ? JSON.parse(raw) : null);
	} catch {
		return DEFAULT_INBOX_DISPLAY;
	}
}

function readSeen(): string[] {
	try {
		const raw = localStorage.getItem(SEEN_KEY);
		const parsed = raw ? JSON.parse(raw) : [];
		return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
	} catch {
		return [];
	}
}

const displayListeners = new Set<() => void>();
let displaySnapshot: InboxDisplay = DEFAULT_INBOX_DISPLAY;
let displayLoaded = false;

function loadDisplay() {
	if (displayLoaded || typeof window === "undefined") return;
	displayLoaded = true;
	displaySnapshot = readDisplay();
}

function subscribeDisplay(listener: () => void) {
	displayListeners.add(listener);
	return () => {
		displayListeners.delete(listener);
	};
}

function getDisplaySnapshot() {
	loadDisplay();
	return displaySnapshot;
}

function writeDisplay(next: InboxDisplay) {
	displaySnapshot = next;
	displayLoaded = true;
	try {
		localStorage.setItem(DISPLAY_KEY, JSON.stringify(next));
	} catch {
		// Ignore storage failures.
	}
	for (const listener of displayListeners) listener();
}

type SeenSnap = { ids: string[]; ready: boolean };
const SERVER_SEEN: SeenSnap = { ids: [], ready: false };
const seenListeners = new Set<() => void>();
let seenSnapshot: SeenSnap = SERVER_SEEN;

function loadSeen() {
	if (seenSnapshot.ready || typeof window === "undefined") return;
	seenSnapshot = { ids: readSeen(), ready: true };
}

function subscribeSeen(listener: () => void) {
	seenListeners.add(listener);
	return () => {
		seenListeners.delete(listener);
	};
}

function getSeenSnapshot() {
	loadSeen();
	return seenSnapshot;
}

function writeSeen(ids: string[]) {
	const next = ids.slice(-500);
	seenSnapshot = { ids: next, ready: true };
	try {
		localStorage.setItem(SEEN_KEY, JSON.stringify(next));
	} catch {
		// Ignore storage failures.
	}
	for (const listener of seenListeners) listener();
}

export function InboxUiProvider({
	status,
	tab,
	tabHrefs,
	statusHrefs,
	total,
	selectedThreadId,
	children,
}: {
	status: InboxStatusId;
	tab: InboxTab;
	tabHrefs: Record<InboxTab, string>;
	statusHrefs: Record<InboxStatusId, string>;
	total: number;
	selectedThreadId: string;
	children: ReactNode;
}) {
	const router = useRouter();
	const display = useSyncExternalStore(subscribeDisplay, getDisplaySnapshot, () => DEFAULT_INBOX_DISPLAY);
	const seen = useSyncExternalStore(subscribeSeen, getSeenSnapshot, () => SERVER_SEEN);
	const [threads, setThreads] = useState<InboxNavThread[]>([]);
	const [index, setIndex] = useState(0);
	const [cursorThreadId, setCursorThreadId] = useState("");

	if (
		selectedThreadId &&
		seen.ready &&
		!seen.ids.includes(selectedThreadId) &&
		typeof window !== "undefined"
	) {
		queueMicrotask(() => {
			if (!getSeenSnapshot().ids.includes(selectedThreadId)) {
				writeSeen([...getSeenSnapshot().ids, selectedThreadId]);
			}
		});
	}

	const setDisplay = useCallback((patch: Partial<InboxDisplay>) => {
		writeDisplay({ ...getDisplaySnapshot(), ...patch });
	}, []);

	const markSeen = useCallback((threadId: string) => {
		const ids = getSeenSnapshot().ids;
		if (ids.includes(threadId)) return;
		writeSeen([...ids, threadId]);
	}, []);

	const markUnread = useCallback((threadId: string) => {
		writeSeen(getSeenSnapshot().ids.filter((id) => id !== threadId));
	}, []);

	const markAllSeen = useCallback(() => {
		writeSeen([...new Set([...getSeenSnapshot().ids, ...threads.map((thread) => thread.threadId)])]);
	}, [threads]);

	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			const target = event.target;
			if (
				target instanceof HTMLElement &&
				(target.isContentEditable ||
					target.tagName === "INPUT" ||
					target.tagName === "TEXTAREA" ||
					target.tagName === "SELECT" ||
					target.closest("a, button"))
			) {
				return;
			}
			const result = reduceInboxKey(
				{ index, tab },
				{ key: event.key, meta: event.metaKey, ctrl: event.ctrlKey },
				threads.length,
			);
			if (!result.effect) return;
			event.preventDefault();
			setIndex(result.state.index);
			const effect = result.effect;
			if (effect.type === "move" || effect.type === "open") {
				const thread = threads[effect.index];
				if (!thread) return;
				setCursorThreadId(thread.threadId);
				if (effect.type === "open") router.push(thread.href);
				document
					.querySelector(`[data-thread-id="${CSS.escape(thread.threadId)}"]`)
					?.scrollIntoView({ block: "nearest" });
				return;
			}
			if (effect.type === "tab") {
				router.push(tabHrefs[effect.tab]);
				return;
			}
			if (effect.type === "reply" || effect.type === "note") {
				const node = document.querySelector<HTMLElement>('[aria-label="Reply"], [aria-label="Remark"]');
				node?.focus();
				return;
			}
			if (effect.type === "select-all") {
				window.dispatchEvent(new CustomEvent("puffin:inbox-select-all"));
				return;
			}
			if (effect.type === "clear") {
				window.dispatchEvent(new CustomEvent("puffin:inbox-clear"));
				return;
			}
			const current = threads.find((thread) => thread.threadId === selectedThreadId) ?? threads[index];
			if (!current) return;
			const status = effect.type === "pending" ? "snoozed" : "closed";
			void applyConversationStatus(status, {
				ticketId: current.ticketId,
				gmailThreadId: current.threadId,
			}).then((result) => {
				if (result.ok) notifyThreadsFiled(status, [current.threadId]);
				router.refresh();
			});
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [index, router, selectedThreadId, tab, tabHrefs, threads]);

	const value = useMemo<InboxUiValue>(
		() => ({
			display,
			setDisplay,
			status,
			tab,
			tabHrefs,
			statusHrefs,
			total,
			selectedThreadId,
			cursorThreadId,
			threads,
			setThreads,
			isUnread: (threadId) => seen.ready && !seen.ids.includes(threadId),
			markSeen,
			markUnread,
			markAllSeen,
		}),
		[
			display,
			markAllSeen,
			markSeen,
			markUnread,
			cursorThreadId,
			seen,
			selectedThreadId,
			setDisplay,
			status,
			statusHrefs,
			tab,
			tabHrefs,
			threads,
			total,
		],
	);

	return <InboxUiContext.Provider value={value}>{children}</InboxUiContext.Provider>;
}

export function useInboxUi(): InboxUiValue {
	const value = useContext(InboxUiContext);
	if (!value) throw new Error("Inbox UI is only available inside the conversation list.");
	return value;
}

export function useInboxUiOptional(): InboxUiValue | null {
	return useContext(InboxUiContext);
}

/** List layout keeps the conversation full-page and hides the empty pane. */
export function InboxThreadSlot({
	threadOpen,
	children,
}: {
	threadOpen: boolean;
	children: ReactNode;
}) {
	const ui = useInboxUiOptional();
	if (ui?.display.layout === "list" && !threadOpen) return null;
	return children;
}
