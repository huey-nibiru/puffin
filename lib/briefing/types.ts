export const TICKET_CATEGORIES = [
	"damaged_item",
	"refund_request",
	"wismo",
	"missing_item",
	"general_inquiry",
	"other",
] as const;

export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const BRIEFING_ITEM_STATUSES = ["proposed", "active"] as const;
export type BriefingItemStatus = (typeof BRIEFING_ITEM_STATUSES)[number];

/** One situation on the ops memo. Stable `id` across briefing versions. */
export type BriefingItem = {
	id: string;
	status: BriefingItemStatus;
	summary: string;
	customerMessage: string;
	/** Exact product name, title, or SKU. Empty means every order in `categories`. */
	matchTitles: string[];
	categories: TicketCategory[];
	startedOn: string;
	reviewBy: string;
	sourceTicketIds: string[];
	pinned: boolean;
	editedBy: string | null;
};

export type MatchedBriefingFact = {
	id: string;
	summary: string;
	customerMessage: string;
	reviewBy: string;
	matchedLineItems: string[];
	categoryWide: boolean;
};

export function isTicketCategory(value: string): value is TicketCategory {
	return (TICKET_CATEGORIES as readonly string[]).includes(value);
}

export function todayIsoDate(now = new Date()): string {
	return now.toISOString().slice(0, 10);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
	if (!ISO_DATE.test(value)) return false;
	const [year, month, day] = value.split("-").map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}
