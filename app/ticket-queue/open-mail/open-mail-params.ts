import {
	CLASSIFICATION_STATUSES,
	EMPTY_MAIL_TICKET_FILTER,
	INBOX_SORTS,
	INBOX_VIEWS,
	MAIL_IGNORE_REASONS,
	MAIL_PRESENCE,
	MAIL_SORT_FIELDS,
	type ClassificationStatus,
	type InboxParams,
	type InboxSort,
	type InboxView,
	type MailSortField,
	type MailTicketFilter,
} from "@/app/email/types";
import { isTicketView, type QueueView } from "../_shared/queue-types";

/** Assignee tab layered on the status section and the filter button. */
export type MailAssignee = "any" | "me" | "unassigned";
import {
	VIEW_CATEGORIES,
	VIEW_PRIORITIES,
	VIEW_STATUSES,
	appendTicketViewQuery,
	type TicketViewFilter,
	type TicketViewQuery,
} from "../queue/ticket-view-filters";

/** Queue view, saved view, or ticket search that the mail list is showing. */
export type MailListLocation = {
	queueView: QueueView;
	search: string;
	saved: TicketViewQuery | null;
	filter: TicketViewFilter | null;
	/** Mine, Unassigned, or All. Omitted on Open means unassigned; elsewhere, everyone. */
	assignee?: MailAssignee;
};

export function parseMailAssignee(value: string | undefined): MailAssignee {
	return explicitMailAssignee(value) ?? "any";
}

/** A `who` value the user chose. Missing and unknown values are not a choice. */
export function explicitMailAssignee(value: string | undefined): MailAssignee | null {
	if (value === "me" || value === "unassigned" || value === "any") return value;
	return null;
}

/**
 * Open inbox starts on Unassigned. Search, a saved view, and a ticket link
 * stay on All so those results are not narrowed to unassigned mail.
 */
export function defaultOpenInboxAssignee(input: {
	queueView: QueueView;
	search: string;
	hasSavedView: boolean;
	hasTicket: boolean;
}): MailAssignee {
	if (input.queueView !== "open") return "any";
	if (input.search.trim() || input.hasSavedView || input.hasTicket) return "any";
	return "unassigned";
}

const PAGE_MAX = 500;

function first(value: string | string[] | undefined): string {
	if (Array.isArray(value)) return value[0] ?? "";
	return value ?? "";
}

function isInboxView(value: string): value is InboxView {
	return (INBOX_VIEWS as readonly string[]).includes(value);
}

function isInboxSort(value: string): value is InboxSort {
	return (INBOX_SORTS as readonly string[]).includes(value);
}

function isClassification(value: string): value is ClassificationStatus {
	return (CLASSIFICATION_STATUSES as readonly string[]).includes(value);
}

function day(value: string): string {
	return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

function oneOf<T extends string>(values: readonly T[], value: string, fallback: T): T {
	return (values as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function parseMailSortField(value: string): MailSortField {
	return oneOf(MAIL_SORT_FIELDS, value, "message");
}

export function sanitizeMailTicketFilter(
	filter: MailTicketFilter | null | undefined,
): MailTicketFilter {
	if (!filter) return { ...EMPTY_MAIL_TICKET_FILTER };
	return {
		priority: oneOf(VIEW_PRIORITIES, filter.priority, "any"),
		status: oneOf(VIEW_STATUSES, filter.status, "any"),
		category: oneOf(VIEW_CATEGORIES, filter.category, "any"),
		classification: oneOf(
			["any", ...CLASSIFICATION_STATUSES] as const,
			filter.classification,
			"any",
		),
		ignoreReason: oneOf(MAIL_IGNORE_REASONS, filter.ignoreReason, "any"),
		attachments: oneOf(MAIL_PRESENCE, filter.attachments, "any"),
		order: oneOf(MAIL_PRESENCE, filter.order, "any"),
	};
}

export function parseMailTicketFilter(
	raw: Record<string, string | string[] | undefined>,
): MailTicketFilter {
	return {
		priority: oneOf(VIEW_PRIORITIES, first(raw.fp), "any"),
		status: oneOf(VIEW_STATUSES, first(raw.fs), "any"),
		category: oneOf(VIEW_CATEGORIES, first(raw.fc), "any"),
		classification: oneOf(
			["any", ...CLASSIFICATION_STATUSES] as const,
			first(raw.fclass),
			"any",
		),
		ignoreReason: oneOf(MAIL_IGNORE_REASONS, first(raw.fignore), "any"),
		attachments: oneOf(MAIL_PRESENCE, first(raw.fatt), "any"),
		order: oneOf(MAIL_PRESENCE, first(raw.forder), "any"),
	};
}

export function mailTicketFilterActive(filter: MailTicketFilter | undefined): boolean {
	if (!filter) return false;
	return (
		filter.priority !== "any" ||
		filter.status !== "any" ||
		filter.category !== "any" ||
		filter.classification !== "any" ||
		filter.ignoreReason !== "any" ||
		filter.attachments !== "any" ||
		filter.order !== "any"
	);
}

/** Mail filters on /main use their own query keys so they don't collide with ticket search. */
export function parseOpenMailSearchParams(
	raw: Record<string, string | string[] | undefined>,
): InboxParams {
	const page = Number.parseInt(first(raw.page), 10);
	const status = first(raw.cstatus);

	return {
		view: isInboxView(first(raw.box)) ? (first(raw.box) as InboxView) : "all",
		q: first(raw.mailq).trim().slice(0, 200),
		from: first(raw.from).trim().slice(0, 320),
		status: isClassification(status) ? status : "",
		fromDate: day(first(raw.fromDate)),
		toDate: day(first(raw.toDate)),
		sort: isInboxSort(first(raw.msort)) ? (first(raw.msort) as InboxSort) : "newest",
		sortBy: parseMailSortField(first(raw.sby)),
		ticketFilter: parseMailTicketFilter(raw),
		page: Number.isFinite(page) ? Math.min(PAGE_MAX, Math.max(1, page)) : 1,
		thread: first(raw.thread).trim().slice(0, 255),
	};
}

export function mailListHref(
	location: MailListLocation,
	params: InboxParams,
	patch: Partial<InboxParams> = {},
): string {
	const next = { ...params, ...patch };
	const search = new URLSearchParams();
	if (location.search) {
		search.set("q", location.search);
	} else if (location.saved) {
		const queueView =
			location.filter &&
			location.filter.status !== "any" &&
			isTicketView(location.filter.status)
				? location.filter.status
				: location.queueView;
		search.set("view", queueView);
		appendTicketViewQuery(search, location.saved);
	} else {
		search.set("view", location.queueView);
	}
	if (next.view !== "all") search.set("box", next.view);
	if (next.q) search.set("mailq", next.q);
	if (next.from) search.set("from", next.from);
	if (next.status) search.set("cstatus", next.status);
	if (next.fromDate) search.set("fromDate", next.fromDate);
	if (next.toDate) search.set("toDate", next.toDate);
	if (next.sort !== "newest") search.set("msort", next.sort);
	if (next.sortBy && next.sortBy !== "message") search.set("sby", next.sortBy);
	const filter = next.ticketFilter;
	if (filter?.priority && filter.priority !== "any") search.set("fp", filter.priority);
	if (filter?.status && filter.status !== "any") search.set("fs", filter.status);
	if (filter?.category && filter.category !== "any") search.set("fc", filter.category);
	if (filter?.classification && filter.classification !== "any") {
		search.set("fclass", filter.classification);
	}
	if (filter?.ignoreReason && filter.ignoreReason !== "any") {
		search.set("fignore", filter.ignoreReason);
	}
	if (filter?.attachments && filter.attachments !== "any") search.set("fatt", filter.attachments);
	if (filter?.order && filter.order !== "any") search.set("forder", filter.order);
	if (next.page > 1) search.set("page", String(next.page));
	if (next.thread) search.set("thread", next.thread);
	const assignee = location.assignee ?? "any";
	const openDefaultsToUnassigned =
		location.queueView === "open" && !location.search && !location.saved;
	if (assignee === "me" || assignee === "unassigned") {
		search.set("who", assignee);
	} else if (assignee === "any" && openDefaultsToUnassigned) {
		search.set("who", "any");
	}
	const qs = search.toString();
	return qs ? `/main?${qs}` : "/main";
}

export function openMailHref(
	params: InboxParams,
	patch: Partial<InboxParams> = {},
): string {
	return mailListHref(
		{ queueView: "open", search: "", saved: null, filter: null },
		params,
		patch,
	);
}
