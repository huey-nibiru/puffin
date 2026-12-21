"use server";

import { loadInbox } from "@/app/email/queries";
import {
	CLASSIFICATION_STATUSES,
	INBOX_SORTS,
	INBOX_VIEWS,
	type ClassificationStatus,
	type InboxParams,
	type InboxSort,
	type InboxView,
	type ThreadListItem,
} from "@/app/email/types";
import { mailThreadScope, openThreadClaim, type MailScopeInput } from "./mail-scope";
import {
	parseMailSortField,
	sanitizeMailTicketFilter,
	type MailListLocation,
} from "./open-mail-params";
import { isQueueView, type QueueView } from "../_shared/queue-types";
import { isTicketViewFilter } from "../queue/ticket-view-filters";

const PAGE_MAX = 500;

export type OpenMailPage = {
	threads: ThreadListItem[];
	total: number;
	page: number;
	pageSize: number;
};

function isView(value: string): value is InboxView {
	return (INBOX_VIEWS as readonly string[]).includes(value);
}

function isSort(value: string): value is InboxSort {
	return (INBOX_SORTS as readonly string[]).includes(value);
}

function isStatus(value: string): value is ClassificationStatus {
	return (CLASSIFICATION_STATUSES as readonly string[]).includes(value);
}

function scopeInput(location: MailListLocation | null | undefined): MailScopeInput {
	const queueView: QueueView =
		location && isQueueView(location.queueView) ? location.queueView : "open";
	const search =
		location && typeof location.search === "string"
			? location.search.slice(0, 200)
			: "";
	const filter =
		location && isTicketViewFilter(location.filter) ? location.filter : null;
	const channel = location?.channel === "gmail" ? location.channel : "";
	const inboxId =
		location && typeof location.inboxId === "string" ? location.inboxId.slice(0, 64) : "";
	const labelId =
		location && typeof location.labelId === "string" ? location.labelId.slice(0, 64) : "";
	return {
		queueView,
		search,
		filter,
		unscoped: location?.unscoped === true,
		channel,
		inboxId,
		labelId,
	};
}

/** Next batch of threads for the current mail view. The first page is rendered by the page itself. */
export async function loadOpenMailPage(
	input: InboxParams,
	location?: MailListLocation | null,
): Promise<OpenMailPage> {
	const page = Number.isFinite(input.page)
		? Math.min(PAGE_MAX, Math.max(1, Math.floor(input.page)))
		: 1;
	const locationInput = scopeInput(location);
	const plainOpen =
		locationInput.queueView === "open" &&
		!locationInput.search &&
		!locationInput.filter &&
		!locationInput.labelId;
	const claim =
		plainOpen && input.thread ? await openThreadClaim(input.thread) : "none";
	const scope = await mailThreadScope(locationInput, {
		keepThreadId: claim === "self" ? input.thread : null,
	});
	const inbox = await loadInbox(
		{
			view: isView(input.view) ? input.view : "all",
			q: input.q.slice(0, 200),
			from: input.from.slice(0, 320),
			status: isStatus(input.status) ? input.status : "",
			fromDate: /^\d{4}-\d{2}-\d{2}$/.test(input.fromDate) ? input.fromDate : "",
			toDate: /^\d{4}-\d{2}-\d{2}$/.test(input.toDate) ? input.toDate : "",
			sort: isSort(input.sort) ? input.sort : "newest",
			sortBy: parseMailSortField(input.sortBy ?? ""),
			ticketFilter: sanitizeMailTicketFilter(input.ticketFilter),
			page,
			thread: "",
			filters: "",
		},
		scope,
	);
	return {
		threads: inbox.threads,
		total: inbox.total,
		page: inbox.page,
		pageSize: inbox.pageSize,
	};
}
