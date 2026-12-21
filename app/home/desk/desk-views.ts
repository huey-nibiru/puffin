import {
	hrefForSavedView,
	iconForFilter,
	isSavedTicketView,
	type SavedTicketView,
	type TicketViewFilter,
} from "@/app/ticket-queue/queue/ticket-view-filters";

const VIEWS_STORAGE_KEY = "puffin-ticket-views";
const MAX_SAVED_VIEWS = 24;

export function readSavedViews(): SavedTicketView[] {
	try {
		const raw = localStorage.getItem(VIEWS_STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw) as unknown;
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(isSavedTicketView).slice(0, MAX_SAVED_VIEWS);
	} catch {
		return [];
	}
}

export function writeSavedViews(views: SavedTicketView[]) {
	try {
		localStorage.setItem(VIEWS_STORAGE_KEY, JSON.stringify(views.slice(0, MAX_SAVED_VIEWS)));
		window.dispatchEvent(new Event("puffin:desk-prefs"));
	} catch {
		// Private mode can block storage.
	}
}

export function createSavedView(name: string, filter: TicketViewFilter): SavedTicketView {
	const view: SavedTicketView = {
		id: crypto.randomUUID(),
		label: name.trim().slice(0, 48) || "New view",
		icon: iconForFilter(filter),
		count: 0,
		filter,
	};
	writeSavedViews([...readSavedViews(), view]);
	return view;
}

export function hrefForDeskView(view: SavedTicketView): string {
	return hrefForSavedView(view);
}
