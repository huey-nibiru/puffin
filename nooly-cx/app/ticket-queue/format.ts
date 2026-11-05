/**
 * Formatting helpers shared by the queue list and detail panel.
 */

/**
 * Compact "waiting since" label used in the queue list and detail header,
 * e.g. "3d", "6h", "30m". Falls back to "now" for anything under a minute.
 */
export function formatWaitingSince(isoDate: string, now: Date = new Date()): string {
	const receivedAt = new Date(isoDate);
	const diffMs = now.getTime() - receivedAt.getTime();
	const minutes = Math.floor(diffMs / (1000 * 60));
	const hours = Math.floor(minutes / 60);
	const days = Math.floor(hours / 24);

	if (days > 0) return `${days}d`;
	if (hours > 0) return `${hours}h`;
	if (minutes > 0) return `${minutes}m`;
	return "now";
}

export function formatReceivedAt(isoDate: string) {
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	}).format(new Date(isoDate));
}
