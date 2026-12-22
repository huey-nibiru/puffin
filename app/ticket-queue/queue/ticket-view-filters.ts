import { isTicketView } from "../_shared/queue-types";

const UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const VIEW_PRIORITIES = ["any", "low", "normal", "high", "urgent"] as const;
export type ViewPriority = (typeof VIEW_PRIORITIES)[number];

export const VIEW_STATUSES = [
	"any",
	"open",
	"snoozed",
	"closed",
	"spam",
	"trash",
] as const;
export type ViewStatus = (typeof VIEW_STATUSES)[number];

export const VIEW_CATEGORIES = [
	"any",
	"damaged_item",
	"refund_request",
	"wismo",
	"missing_item",
	"general_inquiry",
	"other",
] as const;
export type ViewCategory = (typeof VIEW_CATEGORIES)[number];

export const VIEW_ICONS = [
	"open",
	"snoozed",
	"closed",
	"spam",
	"trash",
	"priority",
	"assignee",
	"category",
	"custom",
] as const;
export type TicketViewIcon = (typeof VIEW_ICONS)[number];

/** Filter configuration saved with a sidebar view. */
export type TicketViewFilter = {
	assigned_to: string;
	priority: ViewPriority;
	status: ViewStatus;
	category: ViewCategory;
};

export type SavedTicketView = {
	id: string;
	label: string;
	icon: TicketViewIcon;
	count: number;
	filter: TicketViewFilter;
};

/** Query-string form of a saved view, safe to pass from server to client. */
export type TicketViewQuery = {
	saved: string;
	name?: string;
	assigned?: string;
	priority?: string;
	status?: string;
	category?: string;
};

export const EMPTY_TICKET_VIEW_FILTER: TicketViewFilter = {
	assigned_to: "any",
	priority: "any",
	status: "any",
	category: "any",
};

export const PRIORITY_LABELS: Record<Exclude<ViewPriority, "any">, string> = {
	low: "Low",
	normal: "Normal",
	high: "High",
	urgent: "Urgent",
};

export const STATUS_LABELS: Record<Exclude<ViewStatus, "any">, string> = {
	open: "Open",
	snoozed: "Snoozed",
	closed: "Closed",
	spam: "Spam",
	trash: "Trash",
};

export const CATEGORY_LABELS: Record<Exclude<ViewCategory, "any">, string> = {
	damaged_item: "Damaged item",
	refund_request: "Refund request",
	wismo: "Where is my order",
	missing_item: "Missing item",
	general_inquiry: "General inquiry",
	other: "Other",
};

const BUILTIN_VIEW_IDS = new Set([
	"open",
	"snoozed",
	"closed",
	"mine",
	"unassigned",
	...VIEW_CATEGORIES.filter((category) => category !== "any"),
]);

function isViewId(value: string) {
	return UUID_RE.test(value) || BUILTIN_VIEW_IDS.has(value);
}

function isOneOf<T extends string>(
	values: readonly T[],
	value: string,
): value is T {
	return values.includes(value as T);
}

/**
 * Open and Unassigned list new mail before a ticket exists. Ticket-only
 * filters such as Mine, priority, or category stay ticket-only.
 */
export function openViewIncludesUnfiledMail(
	filter: TicketViewFilter | null | undefined,
): boolean {
	if (!filter) return false;
	if (filter.status !== "open") return false;
	if (filter.priority !== "any" || filter.category !== "any") return false;
	return filter.assigned_to === "any" || filter.assigned_to === "unassigned";
}

export function isTicketViewFilter(value: unknown): value is TicketViewFilter {
	if (!value || typeof value !== "object") return false;
	const filter = value as TicketViewFilter;
	if (typeof filter.assigned_to !== "string") return false;
	if (
		filter.assigned_to !== "any" &&
		filter.assigned_to !== "me" &&
		filter.assigned_to !== "unassigned" &&
		!UUID_RE.test(filter.assigned_to)
	) {
		return false;
	}
	return (
		isOneOf(VIEW_PRIORITIES, filter.priority) &&
		isOneOf(VIEW_STATUSES, filter.status) &&
		isOneOf(VIEW_CATEGORIES, filter.category)
	);
}

export function isSavedTicketView(value: unknown): value is SavedTicketView {
	if (!value || typeof value !== "object") return false;
	const view = value as SavedTicketView;
	return (
		typeof view.id === "string" &&
		UUID_RE.test(view.id) &&
		typeof view.label === "string" &&
		view.label.trim().length > 0 &&
		isOneOf(VIEW_ICONS, view.icon) &&
		typeof view.count === "number" &&
		Number.isFinite(view.count) &&
		isTicketViewFilter(view.filter)
	);
}

export function iconForFilter(filter: TicketViewFilter): TicketViewIcon {
	if (filter.status === "open") return "open";
	if (filter.status === "snoozed") return "snoozed";
	if (filter.status === "closed") return "closed";
	if (filter.status === "spam") return "spam";
	if (filter.status === "trash") return "trash";
	if (filter.priority !== "any") return "priority";
	if (filter.assigned_to !== "any") return "assignee";
	if (filter.category !== "any") return "category";
	return "custom";
}

export function sanitizeViewName(value: string | undefined): string | undefined {
	const trimmed = value?.trim().replace(/\s+/g, " ");
	if (!trimmed) return undefined;
	return trimmed.slice(0, 48);
}

export function readTicketViewQuery(input: {
	saved?: string;
	name?: string;
	assigned?: string;
	priority?: string;
	status?: string;
	category?: string;
}): { filter: TicketViewFilter; query: TicketViewQuery } | null {
	if (!input.saved || !isViewId(input.saved)) return null;
	// Open tickets is the unassigned queue. With no status in the URL it
	// stays on open tickets, so trash, spam, and resolved leave this list.
	const defaultStatus: ViewStatus =
		input.saved === "unassigned" && !input.status ? "open" : "any";
	const filter: TicketViewFilter = {
		assigned_to: input.assigned ?? "any",
		priority: isOneOf(VIEW_PRIORITIES, input.priority ?? "any")
			? (input.priority as ViewPriority) ?? "any"
			: "any",
		status: isOneOf(VIEW_STATUSES, input.status ?? defaultStatus)
			? ((input.status as ViewStatus | undefined) ?? defaultStatus)
			: "any",
		category: isOneOf(VIEW_CATEGORIES, input.category ?? "any")
			? (input.category as ViewCategory) ?? "any"
			: "any",
	};
	if (!isTicketViewFilter(filter)) return null;
	return {
		filter,
		query: {
			saved: input.saved,
			name: sanitizeViewName(input.name),
			assigned: filter.assigned_to !== "any" ? filter.assigned_to : undefined,
			priority: filter.priority !== "any" ? filter.priority : undefined,
			status: filter.status !== "any" ? filter.status : undefined,
			category: filter.category !== "any" ? filter.category : undefined,
		},
	};
}

export function appendTicketViewQuery(
	params: URLSearchParams,
	query?: TicketViewQuery | null,
) {
	if (!query) return;
	params.set("saved", query.saved);
	if (query.name) params.set("name", query.name);
	if (query.assigned) params.set("assigned", query.assigned);
	if (query.priority) params.set("priority", query.priority);
	if (query.status) params.set("status", query.status);
	if (query.category) params.set("category", query.category);
}

export function hrefForSavedView(view: {
	id: string;
	label: string;
	filter: TicketViewFilter;
}): string {
	const params = new URLSearchParams();
	const queueView =
		view.filter.status !== "any" && isTicketView(view.filter.status)
			? view.filter.status
			: "open";
	params.set("view", queueView);
	appendTicketViewQuery(params, {
		saved: view.id,
		name: view.label,
		assigned:
			view.filter.assigned_to !== "any" ? view.filter.assigned_to : undefined,
		priority: view.filter.priority !== "any" ? view.filter.priority : undefined,
		status: view.filter.status !== "any" ? view.filter.status : undefined,
		category: view.filter.category !== "any" ? view.filter.category : undefined,
	});
	return `/main?${params.toString()}`;
}
