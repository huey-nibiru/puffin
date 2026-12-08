/** Pure inbox UI state: display options, filter rows, and keyboard navigation. */

export const INBOX_TABS = ["mine", "unassigned", "all"] as const;
export type InboxTab = (typeof INBOX_TABS)[number];

export const INBOX_STATUSES = [
	"open",
	"pending",
	"resolved",
	"hidden",
	"spam",
	"all",
] as const;
export type InboxStatusId = (typeof INBOX_STATUSES)[number];

export const INBOX_STATUS_LABELS: Record<InboxStatusId, string> = {
	open: "Open",
	pending: "Pending",
	resolved: "Resolved",
	hidden: "Hidden",
	spam: "Spam",
	all: "All",
};

export type InboxDisplay = {
	layout: "split" | "list";
	rows: "compact" | "detailed";
	groupBy: "none" | "customer";
	showTicket: boolean;
	showReason: boolean;
	showLabels: boolean;
};

export const DEFAULT_INBOX_DISPLAY: InboxDisplay = {
	layout: "split",
	rows: "detailed",
	groupBy: "none",
	showTicket: false,
	showReason: true,
	showLabels: true,
};

export function parseInboxDisplay(raw: unknown): InboxDisplay {
	const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
	return {
		layout: value.layout === "list" ? "list" : "split",
		rows: value.rows === "compact" ? "compact" : "detailed",
		groupBy: value.groupBy === "customer" ? "customer" : "none",
		showTicket: value.showTicket === true,
		showReason: value.showReason !== false,
		showLabels: value.showLabels !== false,
	};
}

export const FILTER_OPERATORS = [
	"eq",
	"neq",
	"in",
	"nin",
	"before",
	"after",
	"gt",
	"lt",
] as const;
export type FilterOperator = (typeof FILTER_OPERATORS)[number];

export const FILTER_OPERATOR_LABELS: Record<FilterOperator, string> = {
	eq: "Equal to",
	neq: "Not equal to",
	in: "Is one of",
	nin: "Is not one of",
	before: "Before",
	after: "After",
	gt: "Greater than",
	lt: "Less than",
};

export type FilterFieldKind = "text" | "status" | "date" | "number";

export type FilterField = {
	id: string;
	label: string;
	group: "standard" | "additional";
	kind: FilterFieldKind;
};

export const FILTER_FIELDS: FilterField[] = [
	{ id: "status", label: "Status", group: "standard", kind: "status" },
	{ id: "priority", label: "Priority", group: "standard", kind: "text" },
	{ id: "assignee", label: "Assignee name", group: "standard", kind: "text" },
	{ id: "inbox", label: "Inbox name", group: "standard", kind: "text" },
	{ id: "team", label: "Team name", group: "standard", kind: "text" },
	{ id: "identifier", label: "Conversation identifier", group: "standard", kind: "text" },
	{ id: "campaign", label: "Campaign name", group: "standard", kind: "text" },
	{ id: "labels", label: "Labels", group: "standard", kind: "text" },
	{ id: "reason", label: "Contact reason", group: "standard", kind: "text" },
	{ id: "created_at", label: "Created at", group: "standard", kind: "date" },
	{ id: "last_activity", label: "Last activity", group: "standard", kind: "date" },
	{ id: "hours_created", label: "Hours since created", group: "standard", kind: "number" },
	{ id: "hours_activity", label: "Hours since last activity", group: "standard", kind: "number" },
	{ id: "hours_waiting", label: "Hours waiting for reply", group: "standard", kind: "number" },
	{ id: "hours_first_reply", label: "Hours since first reply", group: "standard", kind: "number" },
	{ id: "first_reply", label: "First reply", group: "standard", kind: "text" },
	{ id: "browser_language", label: "Browser language", group: "additional", kind: "text" },
	{ id: "country", label: "Country name", group: "additional", kind: "text" },
	{ id: "referer", label: "Referer link", group: "additional", kind: "text" },
];

const FIELD_IDS = new Set(FILTER_FIELDS.map((field) => field.id));

export const STATUS_FILTER_VALUES = [
	"all",
	"open",
	"resolved",
	"pending",
	"hidden",
	"spam",
	"merged",
] as const;

export function operatorsFor(kind: FilterFieldKind): FilterOperator[] {
	if (kind === "date") return ["eq", "neq", "before", "after"];
	if (kind === "number") return ["eq", "neq", "gt", "lt"];
	return ["eq", "neq", "in", "nin"];
}

export type FilterRow = {
	field: string;
	operator: FilterOperator;
	value: string;
};

export function defaultFilterRow(): FilterRow {
	return { field: "status", operator: "eq", value: "open" };
}

export function sanitizeFilterRow(raw: unknown): FilterRow | null {
	if (!raw || typeof raw !== "object") return null;
	const row = raw as Record<string, unknown>;
	const field = typeof row.field === "string" ? row.field : "";
	if (!FIELD_IDS.has(field)) return null;
	const kind = FILTER_FIELDS.find((item) => item.id === field)?.kind ?? "text";
	const allowed = operatorsFor(kind);
	const operator = allowed.includes(row.operator as FilterOperator)
		? (row.operator as FilterOperator)
		: "eq";
	const value = typeof row.value === "string" ? row.value.slice(0, 200) : "";
	return { field, operator, value };
}

export function encodeInboxFilters(rows: FilterRow[]): string {
	const clean = rows.map(sanitizeFilterRow).filter((row): row is FilterRow => row != null);
	if (clean.length === 0) return "";
	const json = JSON.stringify(clean);
	const bytes = new TextEncoder().encode(json);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeInboxFilters(raw: string): FilterRow[] {
	const trimmed = raw.trim();
	if (!trimmed) return [];
	try {
		const padded = trimmed.replaceAll("-", "+").replaceAll("_", "/");
		const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
		const binary = atob(padded + pad);
		const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
		const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
		if (!Array.isArray(parsed)) return [];
		return parsed
			.map(sanitizeFilterRow)
			.filter((row): row is FilterRow => row != null)
			.slice(0, 12);
	} catch {
		return [];
	}
}

/** How many filter rows should show as a badge. The default Open row does not count. */
export function filterBadgeCount(rows: FilterRow[]): number {
	if (rows.length === 0) return 0;
	if (
		rows.length === 1 &&
		rows[0]?.field === "status" &&
		rows[0].operator === "eq" &&
		rows[0].value === "open"
	) {
		return 0;
	}
	return rows.length;
}

export type InboxKeyState = { index: number; tab: InboxTab };

export type InboxKeyEffect =
	| { type: "move"; index: number }
	| { type: "open"; index: number }
	| { type: "tab"; tab: InboxTab }
	| { type: "reply" }
	| { type: "note" }
	| { type: "pending" }
	| { type: "resolve" }
	| { type: "select-all" }
	| { type: "clear" };

export function reduceInboxKey(
	state: InboxKeyState,
	input: { key: string; meta: boolean; ctrl: boolean },
	count: number,
): { state: InboxKeyState; effect: InboxKeyEffect | null } {
	const last = Math.max(0, count - 1);
	const key = input.key;
	if ((input.meta || input.ctrl) && key.toLowerCase() === "a") {
		return { state, effect: { type: "select-all" } };
	}
	if (key === "ArrowDown" || key === "j" || key === "J") {
		const index = count === 0 ? 0 : Math.min(last, state.index + 1);
		return { state: { ...state, index }, effect: { type: "move", index } };
	}
	if (key === "ArrowUp" || key === "k" || key === "K") {
		const index = count === 0 ? 0 : Math.max(0, state.index - 1);
		return { state: { ...state, index }, effect: { type: "move", index } };
	}
	if (key === "Enter") {
		return { state, effect: count === 0 ? null : { type: "open", index: state.index } };
	}
	if (key === "ArrowRight") {
		const next = INBOX_TABS[Math.min(INBOX_TABS.length - 1, INBOX_TABS.indexOf(state.tab) + 1)] ?? "all";
		return { state: { index: 0, tab: next }, effect: { type: "tab", tab: next } };
	}
	if (key === "ArrowLeft") {
		const next = INBOX_TABS[Math.max(0, INBOX_TABS.indexOf(state.tab) - 1)] ?? "mine";
		return { state: { index: 0, tab: next }, effect: { type: "tab", tab: next } };
	}
	if (key === "r" || key === "R") return { state, effect: { type: "reply" } };
	if (key === "n" || key === "N") return { state, effect: { type: "note" } };
	if (key === "h" || key === "H") return { state, effect: { type: "pending" } };
	if (key === "e" || key === "E") return { state, effect: { type: "resolve" } };
	if (key === "Escape") return { state: { ...state, index: 0 }, effect: { type: "clear" } };
	return { state, effect: null };
}

const AVATAR_COLORS = [
	"#E11D48",
	"#EA580C",
	"#CA8A04",
	"#16A34A",
	"#0D9488",
	"#2563EB",
	"#7C3AED",
	"#DB2777",
];

export function avatarColor(name: string): string {
	let hash = 0;
	for (let i = 0; i < name.length; i += 1) {
		hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
	}
	return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? AVATAR_COLORS[0];
}

export function emptyListTitle(status: InboxStatusId): string {
	if (status === "all") return "No conversations";
	return `No ${INBOX_STATUS_LABELS[status].toLowerCase()} conversations`;
}
