export const WORKFLOW_SORTS = [
	"newest",
	"oldest",
	"order-desc",
	"order-asc",
] as const;
export type WorkflowSort = (typeof WORKFLOW_SORTS)[number];

export const WORKFLOW_STATUSES = [
	"active",
	"new",
	"ticketed",
	"dismissed",
	"all",
] as const;
export type WorkflowStatusFilter = (typeof WORKFLOW_STATUSES)[number];

export const WORKFLOW_TYPES = ["any", "potential_damage"] as const;
export type WorkflowTypeFilter = (typeof WORKFLOW_TYPES)[number];

export const WORKFLOW_MATCHES = ["any", "matched", "unmatched"] as const;
export type WorkflowMatchFilter = (typeof WORKFLOW_MATCHES)[number];

export type WorkflowListQuery = {
	sort: WorkflowSort;
	status: WorkflowStatusFilter;
	type: WorkflowTypeFilter;
	match: WorkflowMatchFilter;
};

export const DEFAULT_WORKFLOW_LIST_QUERY: WorkflowListQuery = {
	sort: "newest",
	status: "active",
	type: "any",
	match: "any",
};

export const WORKFLOW_SORT_LABELS: Record<WorkflowSort, string> = {
	newest: "Newest",
	oldest: "Oldest",
	"order-desc": "Order number (high to low)",
	"order-asc": "Order number (low to high)",
};

export const WORKFLOW_STATUS_LABELS: Record<WorkflowStatusFilter, string> = {
	active: "Active",
	new: "Needs review",
	ticketed: "Ticket created",
	dismissed: "Dismissed",
	all: "All",
};

export const WORKFLOW_TYPE_LABELS: Record<WorkflowTypeFilter, string> = {
	any: "Any",
	potential_damage: "Potential damaged order",
};

export const WORKFLOW_MATCH_LABELS: Record<WorkflowMatchFilter, string> = {
	any: "Any",
	matched: "Matched",
	unmatched: "Not matched",
};

export function workflowListFiltersActive(query: WorkflowListQuery): boolean {
	return (
		query.status !== DEFAULT_WORKFLOW_LIST_QUERY.status ||
		query.type !== DEFAULT_WORKFLOW_LIST_QUERY.type ||
		query.match !== DEFAULT_WORKFLOW_LIST_QUERY.match
	);
}

export function parseWorkflowListParams(input: {
	wsort?: string;
	wstatus?: string;
	wtype?: string;
	wmatch?: string;
}): WorkflowListQuery {
	return {
		sort: isOneOf(WORKFLOW_SORTS, input.wsort)
			? input.wsort
			: DEFAULT_WORKFLOW_LIST_QUERY.sort,
		status: isOneOf(WORKFLOW_STATUSES, input.wstatus)
			? input.wstatus
			: DEFAULT_WORKFLOW_LIST_QUERY.status,
		type: isOneOf(WORKFLOW_TYPES, input.wtype)
			? input.wtype
			: DEFAULT_WORKFLOW_LIST_QUERY.type,
		match: isOneOf(WORKFLOW_MATCHES, input.wmatch)
			? input.wmatch
			: DEFAULT_WORKFLOW_LIST_QUERY.match,
	};
}

export function workflowListHref(query: WorkflowListQuery): string {
	const params = new URLSearchParams();
	params.set("view", "order-updates");
	if (query.sort !== DEFAULT_WORKFLOW_LIST_QUERY.sort) {
		params.set("wsort", query.sort);
	}
	if (query.status !== DEFAULT_WORKFLOW_LIST_QUERY.status) {
		params.set("wstatus", query.status);
	}
	if (query.type !== DEFAULT_WORKFLOW_LIST_QUERY.type) {
		params.set("wtype", query.type);
	}
	if (query.match !== DEFAULT_WORKFLOW_LIST_QUERY.match) {
		params.set("wmatch", query.match);
	}
	return `/main?${params.toString()}`;
}

function isOneOf<T extends string>(
	options: readonly T[],
	value: string | undefined,
): value is T {
	return options.includes(value as T);
}
