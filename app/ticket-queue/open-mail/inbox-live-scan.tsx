"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

const SCAN_MS = 5_000;
const IDLE_MS = 30_000;

type ScanResult = {
	connected?: boolean;
	ingested?: number;
	revision?: string;
};

/** Scans the mailbox and reloads the inbox when new mail arrives. */
export function InboxLiveScan() {
	const router = useRouter();
	const revisionRef = useRef<string | null>(null);
	const pendingRef = useRef(false);

	useEffect(() => {
		let cancelled = false;
		let running = false;
		let timer = 0;

		function refresh() {
			if (document.hidden) {
				pendingRef.current = true;
				return;
			}
			pendingRef.current = false;
			router.refresh();
		}

		async function scan() {
			window.clearTimeout(timer);
			if (running || cancelled) return;
			running = true;
			const started = Date.now();
			let wait = SCAN_MS;
			try {
				if (document.hidden) {
					if (pendingRef.current) refresh();
				} else {
					const response = await fetch("/api/gmail/inbox-scan", { cache: "no-store" });
					if (response.ok && !cancelled) {
						const data = (await response.json()) as ScanResult;
						const revision = data.revision ?? "";
						const changed =
							revisionRef.current !== null &&
							revision !== "" &&
							revision !== revisionRef.current;
						if (changed || (data.ingested ?? 0) > 0) refresh();
						if (revision) revisionRef.current = revision;
						if (data.connected === false) wait = IDLE_MS;
					}
				}
			} catch {
				// The next pass tries again.
			} finally {
				running = false;
				if (!cancelled) {
					const delay = Math.max(1_000, wait - (Date.now() - started));
					timer = window.setTimeout(scan, delay);
				}
			}
		}

		function onVisible() {
			if (!document.hidden) void scan();
		}

		document.addEventListener("visibilitychange", onVisible);
		void scan();
		return () => {
			cancelled = true;
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [router]);

	return null;
}
