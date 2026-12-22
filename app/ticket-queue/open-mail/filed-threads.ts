import type { TicketView } from "../_shared/queue-types";
import type { MailListLocation } from "./open-mail-params";

export const THREADS_FILED_EVENT = "puffin:threads-filed";

export type ThreadsFiledDetail = {
	status: TicketView;
	threadIds: string[];
};

/**
 * True when filing into `status` takes a conversation out of the list on screen.
 * Search and All keep every status. Mine keeps Open (the assignee stays).
 * Snooze, close, spam, and trash leave Mine. Every other section keeps only its own status.
 */
export function statusLeavesQueue(location: MailListLocation, status: TicketView): boolean {
	if (location.search.trim() || location.unscoped) return false;
	const filtered = location.filter?.status;
	if (filtered && filtered !== "any") return filtered !== status;
	if (location.queueView === "mine") return status !== "open";
	if (location.queueView === "order-updates") return false;
	return location.queueView !== status;
}

export function notifyThreadsFiled(status: TicketView, threadIds: string[]) {
	if (threadIds.length === 0 || typeof window === "undefined") return;
	window.dispatchEvent(
		new CustomEvent<ThreadsFiledDetail>(THREADS_FILED_EVENT, {
			detail: { status, threadIds },
		}),
	);
}
