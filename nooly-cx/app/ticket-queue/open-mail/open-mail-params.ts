import {
	CLASSIFICATION_STATUSES,
	INBOX_SORTS,
	INBOX_VIEWS,
	type ClassificationStatus,
	type InboxParams,
	type InboxSort,
	type InboxView,
} from "@/app/email/types";
import { isTicketView, type QueueView } from "../_shared/queue-types";
import {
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
};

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
	if (next.page > 1) search.set("page", String(next.page));
	if (next.thread) search.set("thread", next.thread);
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
