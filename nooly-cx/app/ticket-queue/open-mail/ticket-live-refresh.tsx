"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Reloads the open ticket when its assignee or status changes. */
export function TicketLiveRefresh({ ticketId }: { ticketId: string }) {
	const router = useRouter();
	const pendingRef = useRef(false);

	useEffect(() => {
		function refresh() {
			if (document.hidden) {
				pendingRef.current = true;
				return;
			}
			pendingRef.current = false;
			router.refresh();
		}

		function onVisible() {
			if (!document.hidden && pendingRef.current) refresh();
		}

		const source = new EventSource(`/api/tickets/${ticketId}/thread-stream`);
		source.addEventListener("ticket", refresh);
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			source.removeEventListener("ticket", refresh);
			source.close();
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [ticketId, router]);

	return null;
}
