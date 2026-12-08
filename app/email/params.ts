import {
	CLASSIFICATION_STATUSES,
	INBOX_SORTS,
	INBOX_VIEWS,
	type ClassificationStatus,
	type InboxParams,
	type InboxSort,
	type InboxView,
} from "./types";

const PAGE_MAX = 500;

type RawSearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
	if (Array.isArray(value)) return value[0] ?? "";
	return value ?? "";
}

function isView(value: string): value is InboxView {
	return (INBOX_VIEWS as readonly string[]).includes(value);
}

function isSort(value: string): value is InboxSort {
	return (INBOX_SORTS as readonly string[]).includes(value);
}

function isStatus(value: string): value is ClassificationStatus {
	return (CLASSIFICATION_STATUSES as readonly string[]).includes(value);
}

function day(value: string): string {
	return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

export function parseInboxSearchParams(raw: RawSearchParams): InboxParams {
	const viewValue = first(raw.view);
	const sortValue = first(raw.sort);
	const statusValue = first(raw.status);
	const page = Number.parseInt(first(raw.page), 10);

	return {
		view: isView(viewValue) ? viewValue : "all",
		q: first(raw.q).trim().slice(0, 200),
		from: first(raw.from).trim().slice(0, 320),
		status: isStatus(statusValue) ? statusValue : "",
		fromDate: day(first(raw.fromDate)),
		toDate: day(first(raw.toDate)),
		sort: isSort(sortValue) ? sortValue : "newest",
		page: Number.isFinite(page) ? Math.min(PAGE_MAX, Math.max(1, page)) : 1,
		thread: first(raw.thread).trim().slice(0, 255),
		filters: "",
	};
}

export function inboxHref(
	params: InboxParams,
	patch: Partial<InboxParams> = {},
): string {
	const next = { ...params, ...patch };
	const search = new URLSearchParams();
	if (next.view !== "all") search.set("view", next.view);
	if (next.q) search.set("q", next.q);
	if (next.from) search.set("from", next.from);
	if (next.status) search.set("status", next.status);
	if (next.fromDate) search.set("fromDate", next.fromDate);
	if (next.toDate) search.set("toDate", next.toDate);
	if (next.sort !== "newest") search.set("sort", next.sort);
	if (next.page > 1) search.set("page", String(next.page));
	if (next.thread) search.set("thread", next.thread);
	const query = search.toString();
	return query ? `/email?${query}` : "/email";
}

export const STATUS_LABELS: Record<ClassificationStatus, string> = {
	unclassified: "Unclassified",
	processing: "Processing",
	ignored: "Ignored",
	needs_review: "Needs review",
	linked_to_ticket: "Linked to ticket",
};
