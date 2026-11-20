import {
	isIsoDate,
	isTicketCategory,
	type BriefingItem,
	type BriefingItemStatus,
	type TicketCategory,
} from "./types";

const MAX_ITEMS = 30;
const MAX_SUMMARY = 280;
const MAX_MESSAGE = 500;
const MAX_TITLES = 20;
const MAX_TITLE = 120;

export function parseStoredItems(value: unknown): BriefingItem[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((entry) => {
		const item = parseItem(entry);
		return item ? [item] : [];
	});
}

function parseItem(value: unknown): BriefingItem | null {
	if (!value || typeof value !== "object") return null;
	const row = value as Record<string, unknown>;
	if (typeof row.id !== "string" || !row.id) return null;
	if (row.status !== "proposed" && row.status !== "active") return null;
	if (typeof row.summary !== "string" || typeof row.customerMessage !== "string") {
		return null;
	}
	if (!Array.isArray(row.categories) || !Array.isArray(row.matchTitles)) return null;
	const categories = row.categories.filter(
		(category): category is TicketCategory =>
			typeof category === "string" && isTicketCategory(category),
	);
	if (!categories.length) return null;
	if (typeof row.startedOn !== "string" || !isIsoDate(row.startedOn)) return null;
	if (typeof row.reviewBy !== "string" || !isIsoDate(row.reviewBy)) return null;
	return {
		id: row.id,
		status: row.status,
		summary: row.summary,
		customerMessage: row.customerMessage,
		matchTitles: row.matchTitles.filter(
			(title): title is string => typeof title === "string" && title.trim().length > 0,
		),
		categories,
		startedOn: row.startedOn,
		reviewBy: row.reviewBy,
		sourceTicketIds: Array.isArray(row.sourceTicketIds)
			? row.sourceTicketIds.filter((id): id is string => typeof id === "string")
			: [],
		pinned: row.pinned === true,
		editedBy: typeof row.editedBy === "string" ? row.editedBy : null,
	};
}

export type ItemDraft = {
	summary: string;
	customerMessage: string;
	matchTitles: string[];
	categories: TicketCategory[];
	startedOn: string;
	reviewBy: string;
};

export function itemDraftFromForm(formData: FormData): ItemDraft | { error: string } {
	const summary = String(formData.get("summary") ?? "").trim();
	const customerMessage = String(formData.get("customerMessage") ?? "").trim();
	const startedOn = String(formData.get("startedOn") ?? "").trim();
	const reviewBy = String(formData.get("reviewBy") ?? "").trim();
	const categories = formData
		.getAll("categories")
		.filter((value): value is string => typeof value === "string")
		.filter(isTicketCategory);
	const matchTitles = String(formData.get("matchTitles") ?? "")
		.split(/\n|,/)
		.map((title) => title.trim())
		.filter(Boolean);

	if (!summary) return { error: "Add a short summary." };
	if (summary.length > MAX_SUMMARY) {
		return { error: `Summary must be ${MAX_SUMMARY} characters or fewer.` };
	}
	if (!customerMessage) return { error: "Add what agents are telling customers." };
	if (customerMessage.length > MAX_MESSAGE) {
		return { error: `The customer message must be ${MAX_MESSAGE} characters or fewer.` };
	}
	if (!categories.length) return { error: "Pick at least one ticket category." };
	if (matchTitles.length > MAX_TITLES) {
		return { error: `Add at most ${MAX_TITLES} product names.` };
	}
	if (matchTitles.some((title) => title.length > MAX_TITLE)) {
		return { error: `Each product name must be ${MAX_TITLE} characters or fewer.` };
	}
	if (!isIsoDate(startedOn) || !isIsoDate(reviewBy)) {
		return { error: "Start and review dates must be real dates." };
	}
	if (reviewBy < startedOn) {
		return { error: "Review date must be on or after the start date." };
	}

	return { summary, customerMessage, matchTitles, categories, startedOn, reviewBy };
}

export function assertRoomForItem(count: number): string | null {
	if (count >= MAX_ITEMS) {
		return `The memo holds ${MAX_ITEMS} items. Remove one before adding another.`;
	}
	return null;
}

export function withStatus(
	draft: ItemDraft,
	fields: { id: string; status: BriefingItemStatus; editedBy: string | null; pinned: boolean; sourceTicketIds: string[] },
): BriefingItem {
	return { ...draft, ...fields };
}
