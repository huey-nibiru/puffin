/**
 * Formatting helpers shared by the queue list and detail panel.
 */

import { findPreviousMessageHeader } from "@/lib/gmail/strip-quoted";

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

/** e.g. "Mar 12, 2024 · 1y 5mo" — first-order date plus elapsed time. */
export function formatCustomerSince(isoDate: string, now: Date = new Date()): string {
	const start = new Date(isoDate);
	const dateLabel = new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	}).format(start);

	let months =
		(now.getFullYear() - start.getFullYear()) * 12 +
		(now.getMonth() - start.getMonth());
	if (now.getDate() < start.getDate()) months -= 1;

	if (months < 1) {
		const days = Math.max(
			0,
			Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)),
		);
		if (days === 0) return `${dateLabel} · today`;
		return `${dateLabel} · ${days}d`;
	}

	const years = Math.floor(months / 12);
	const leftoverMonths = months % 12;
	if (years > 0 && leftoverMonths > 0) return `${dateLabel} · ${years}y ${leftoverMonths}mo`;
	if (years > 0) return `${dateLabel} · ${years}y`;
	return `${dateLabel} · ${leftoverMonths}mo`;
}

/** Shopify enum / snake_case → "In transit". */
export function formatShopifyStatus(value: string | null | undefined): string | null {
	if (!value) return null;
	const spaced = value.replace(/_/g, " ").trim().toLowerCase();
	if (!spaced) return null;
	return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function formatShortDate(isoDate: string): string {
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
	}).format(new Date(isoDate));
}

/** e.g. "Mar 12, 2024" — calendar date with no relative suffix. */
export function formatLongDate(isoDate: string): string {
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	}).format(new Date(isoDate));
}

/** e.g. "today", "yesterday", "18d ago", "3mo ago". */
export function formatRelativeDaysAgo(isoDate: string, now: Date = new Date()): string {
	const start = new Date(isoDate);
	const days = Math.max(
		0,
		Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)),
	);
	if (days === 0) return "today";
	if (days === 1) return "yesterday";
	if (days < 30) return `${days}d ago`;

	const months =
		(now.getFullYear() - start.getFullYear()) * 12 +
		(now.getMonth() - start.getMonth()) -
		(now.getDate() < start.getDate() ? 1 : 0);
	if (months < 12) return `${Math.max(1, months)}mo ago`;

	const years = Math.floor(months / 12);
	const leftoverMonths = months % 12;
	if (leftoverMonths > 0) return `${years}y ${leftoverMonths}mo ago`;
	return `${years}y ago`;
}

/** e.g. "18m", "1h 4m". */
export function formatHandleMinutes(minutes: number): string {
	if (!Number.isFinite(minutes) || minutes < 0) return "—";
	if (minutes < 1) return "<1m";
	const total = Math.round(minutes);
	const hours = Math.floor(total / 60);
	const leftover = total % 60;
	if (hours === 0) return `${leftover}m`;
	if (leftover === 0) return `${hours}h`;
	return `${hours}h ${leftover}m`;
}

export function formatCurrency(amount: number, currency = "USD"): string {
	return new Intl.NumberFormat("en-US", {
		style: "currency",
		currency,
		minimumFractionDigits: 2,
	}).format(amount);
}

/** Latest customer-written body, with quoted thread history stripped. */
export function getLatestMessage(body: string | null | undefined): string {
	if (!body) return "";

	const quoteStartPatterns = [
		/^[ \t]*>.*$/m,
		/^[ \t]*On .{0,150} wrote:[ \t]*$/m,
		/^[ \t]*-{2,}[ \t]*Original Message[ \t]*-{2,}/im,
		/^[ \t]*From:[ \t].+\n(?:[ \t]*Sent|[ \t]*Date):/im,
	];

	let cutIndex = body.length;
	for (const pattern of quoteStartPatterns) {
		const match = body.match(pattern);
		if (match && match.index !== undefined && match.index < cutIndex) {
			cutIndex = match.index;
		}
	}

	const previousHeader = findPreviousMessageHeader(body);
	if (previousHeader && previousHeader.start < cutIndex) {
		cutIndex = previousHeader.start;
	}

	let latest = body.slice(0, cutIndex).trimEnd();
	latest = latest.replace(
		/\n?[ \t]*Sent from my (iPhone|iPad|Android|Galaxy|Samsung)[^\n]*$/i,
		"",
	);

	return latest.trim();
}

/** Prefer the teammate's name; fall back to email when none is set. */
export function formatAssigneeName(user: {
	name: string | null;
	email: string;
}): string {
	const name = user.name?.trim();
	return name || user.email;
}

/** First letters of the first two name/email parts, e.g. "Ada Chen" → "AC". */
export function formatInitials(name: string) {
	return name
		.split(/[\s@.]+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase())
		.join("");
}

/** Name plus email, e.g. "Ada Chen · ada@drinknooly.com". */
export function formatAssigneeWithEmail(user: {
	name: string | null;
	email: string;
}): string {
	const name = user.name?.trim();
	return name ? `${name} · ${user.email}` : user.email;
}
