"use client";

import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import type { TicketAlertSnapshot } from "../_shared/queue-types";

const POLL_MS = 4_000;
const LAST_READ_KEY_PREFIX = "puffin-ticket-last-read:";
const ALERT_SRC = "/new-ticket-alert.mp3";

type TicketAlertsContextValue = {
	unreadCount: number;
	isUnread: (ticketId: string) => boolean;
	markTicketRead: (ticketId: string) => void;
	markTicketUnread: (ticketId: string) => void;
	releaseUnreadSuppress: (ticketId: string) => void;
};

const TicketAlertsContext = createContext<TicketAlertsContextValue | null>(
	null,
);

const EMPTY_ALERTS: TicketAlertsContextValue = {
	unreadCount: 0,
	isUnread: () => false,
	markTicketRead: () => {},
	markTicketUnread: () => {},
	releaseUnreadSuppress: () => {},
};

export function useTicketAlerts(): TicketAlertsContextValue {
	return useContext(TicketAlertsContext) ?? EMPTY_ALERTS;
}

function sameIdList(left: string[], right: string[]) {
	if (left.length !== right.length) return false;
	for (let i = 0; i < left.length; i++) {
		if (left[i] !== right[i]) return false;
	}
	return true;
}

export function TicketReadTracker({ ticketId }: { ticketId?: string }) {
	const { markTicketRead, releaseUnreadSuppress } = useTicketAlerts();
	const previousIdRef = useRef<string | undefined>(undefined);
	useEffect(() => {
		const previousId = previousIdRef.current;
		if (previousId && previousId !== ticketId) {
			releaseUnreadSuppress(previousId);
		}
		previousIdRef.current = ticketId;
		if (ticketId) markTicketRead(ticketId);
	}, [ticketId, markTicketRead, releaseUnreadSuppress]);
	return null;
}

export function TicketAlertsProvider({ children }: { children: ReactNode }) {
	const router = useRouter();
	const [unreadIds, setUnreadIds] = useState<string[]>([]);
	const lastReadRef = useRef<Record<string, string>>({});
	const unreadSuppressRef = useRef(new Set<string>());
	const openIdsRef = useRef<Set<string> | null>(null);
	const inboundAtRef = useRef<Map<string, string | null>>(new Map());
	const userIdRef = useRef<string | null>(null);
	const selectedTicketIdRef = useRef<string | null>(null);
	const audioRef = useRef<HTMLAudioElement | null>(null);
	const unlockedRef = useRef(false);
	const lastPlayAtRef = useRef(0);
	const lastRefreshAtRef = useRef(0);

	const persistLastRead = useCallback(() => {
		const userId = userIdRef.current;
		if (!userId) return;
		try {
			localStorage.setItem(
				`${LAST_READ_KEY_PREFIX}${userId}`,
				JSON.stringify(lastReadRef.current),
			);
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
	}, []);

	const loadLastRead = useCallback((userId: string) => {
		if (userIdRef.current === userId) return;
		userIdRef.current = userId;
		try {
			const raw = localStorage.getItem(`${LAST_READ_KEY_PREFIX}${userId}`);
			lastReadRef.current = raw
				? (JSON.parse(raw) as Record<string, string>)
				: {};
		} catch {
			lastReadRef.current = {};
		}
	}, []);

	const refreshQueue = useCallback(() => {
		const now = Date.now();
		if (now - lastRefreshAtRef.current < 2_500) return;
		lastRefreshAtRef.current = now;
		router.refresh();
	}, [router]);

	const playAlert = useCallback(() => {
		const now = Date.now();
		if (now - lastPlayAtRef.current < 1_200) return;
		lastPlayAtRef.current = now;
		const audio = audioRef.current ?? new Audio(ALERT_SRC);
		audioRef.current = audio;
		audio.currentTime = 0;
		void audio.play().catch(() => {
			// Autoplay can stay blocked until the next user gesture.
		});
	}, []);

	const markTicketRead = useCallback(
		(ticketId: string) => {
			if (unreadSuppressRef.current.has(ticketId)) return;
			const inboundAt = inboundAtRef.current.get(ticketId) ?? null;
			const readAt = inboundAt ?? new Date().toISOString();
			if (lastReadRef.current[ticketId] === readAt) {
				setUnreadIds((current) =>
					current.includes(ticketId)
						? current.filter((id) => id !== ticketId)
						: current,
				);
				return;
			}
			lastReadRef.current = {
				...lastReadRef.current,
				[ticketId]: readAt,
			};
			persistLastRead();
			setUnreadIds((current) => current.filter((id) => id !== ticketId));
		},
		[persistLastRead],
	);

	const markTicketUnread = useCallback(
		(ticketId: string) => {
			lastReadRef.current = {
				...lastReadRef.current,
				[ticketId]: "1970-01-01T00:00:00.000Z",
			};
			unreadSuppressRef.current.add(ticketId);
			persistLastRead();
			setUnreadIds((current) =>
				current.includes(ticketId) ? current : [...current, ticketId],
			);
		},
		[persistLastRead],
	);

	const releaseUnreadSuppress = useCallback((ticketId: string) => {
		unreadSuppressRef.current.delete(ticketId);
	}, []);

	useEffect(() => {
		function unlock() {
			if (unlockedRef.current) return;
			const audio = audioRef.current ?? new Audio(ALERT_SRC);
			audioRef.current = audio;
			audio.muted = true;
			void audio
				.play()
				.then(() => {
					audio.pause();
					audio.currentTime = 0;
					audio.muted = false;
					unlockedRef.current = true;
				})
				.catch(() => {});
		}
		window.addEventListener("pointerdown", unlock);
		return () => window.removeEventListener("pointerdown", unlock);
	}, []);

	useEffect(() => {
		function syncSelected() {
			const ticket = new URLSearchParams(window.location.search).get("ticket");
			selectedTicketIdRef.current = ticket;
		}
		syncSelected();
		window.addEventListener("popstate", syncSelected);
		return () => window.removeEventListener("popstate", syncSelected);
	}, []);

	useEffect(() => {
		let cancelled = false;
		let timer: number | undefined;

		async function poll() {
			try {
				if (!document.hidden) {
					const response = await fetch("/api/ticket-alerts", {
						cache: "no-store",
					});
					if (!response.ok || cancelled) return;
					const snapshot = (await response.json()) as TicketAlertSnapshot;
					if (cancelled) return;
					applySnapshot(snapshot);
				}
			} catch {
				// Keep polling even if a single request fails.
			} finally {
				if (!cancelled) {
					timer = window.setTimeout(poll, POLL_MS);
				}
			}
		}

		function applySnapshot(snapshot: TicketAlertSnapshot) {
			loadLastRead(snapshot.userId);
			selectedTicketIdRef.current = new URLSearchParams(
				window.location.search,
			).get("ticket");

			const nextOpen = new Set(snapshot.openTicketIds);
			let shouldRefresh = false;
			let shouldPlay = false;

			if (openIdsRef.current) {
				for (const id of nextOpen) {
					if (!openIdsRef.current.has(id)) {
						shouldPlay = true;
						shouldRefresh = true;
						break;
					}
				}
			}
			openIdsRef.current = nextOpen;

			const nextUnread: string[] = [];
			const lastRead = { ...lastReadRef.current };
			let lastReadChanged = false;

			for (const ticket of snapshot.myTickets) {
				const previousInbound = inboundAtRef.current.get(ticket.id);
				inboundAtRef.current.set(ticket.id, ticket.latestInboundAt);

				if (!(ticket.id in lastRead)) {
					lastRead[ticket.id] =
						ticket.latestInboundAt ?? new Date().toISOString();
					lastReadChanged = true;
				}

				const isNewInbound =
					previousInbound !== undefined &&
					ticket.latestInboundAt != null &&
					ticket.latestInboundAt !== previousInbound &&
					(previousInbound == null || ticket.latestInboundAt > previousInbound);

				if (isNewInbound) {
					shouldPlay = true;
					shouldRefresh = true;
					if (selectedTicketIdRef.current === ticket.id) {
						lastRead[ticket.id] = ticket.latestInboundAt as string;
						lastReadChanged = true;
					}
				}

				const readAt = lastRead[ticket.id];
				if (
					ticket.latestInboundAt &&
					readAt &&
					ticket.latestInboundAt > readAt
				) {
					nextUnread.push(ticket.id);
				}
			}

			if (lastReadChanged) {
				lastReadRef.current = lastRead;
				persistLastRead();
			}

			setUnreadIds((current) =>
				sameIdList(current, nextUnread) ? current : nextUnread,
			);
			if (shouldPlay) playAlert();
			if (shouldRefresh) refreshQueue();
		}

		function onInbound(event: Event) {
			const detail = (
				event as CustomEvent<{
					ticketId?: string;
					latestInboundAt?: string | null;
				}>
			).detail;
			if (!detail?.ticketId) return;

			selectedTicketIdRef.current = new URLSearchParams(
				window.location.search,
			).get("ticket");
			const latest = detail.latestInboundAt ?? new Date().toISOString();
			inboundAtRef.current.set(detail.ticketId, latest);
			playAlert();

			if (selectedTicketIdRef.current === detail.ticketId) {
				lastReadRef.current = {
					...lastReadRef.current,
					[detail.ticketId]: latest,
				};
				persistLastRead();
				setUnreadIds((current) =>
					current.filter((id) => id !== detail.ticketId),
				);
			} else {
				setUnreadIds((current) =>
					current.includes(detail.ticketId as string)
						? current
						: [...current, detail.ticketId as string],
				);
			}
			refreshQueue();
		}

		void poll();
		function onVisible() {
			if (document.hidden || cancelled) return;
			if (timer !== undefined) window.clearTimeout(timer);
			void poll();
		}
		window.addEventListener("puffin:inbound-message", onInbound);
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			cancelled = true;
			if (timer !== undefined) window.clearTimeout(timer);
			window.removeEventListener("puffin:inbound-message", onInbound);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [loadLastRead, persistLastRead, playAlert, refreshQueue]);

	const unreadSet = useMemo(() => new Set(unreadIds), [unreadIds]);
	const value = useMemo<TicketAlertsContextValue>(
		() => ({
			unreadCount: unreadIds.length,
			isUnread: (ticketId: string) => unreadSet.has(ticketId),
			markTicketRead,
			markTicketUnread,
			releaseUnreadSuppress,
		}),
		[
			unreadIds.length,
			unreadSet,
			markTicketRead,
			markTicketUnread,
			releaseUnreadSuppress,
		],
	);

	return (
		<TicketAlertsContext.Provider value={value}>
			{children}
		</TicketAlertsContext.Provider>
	);
}
