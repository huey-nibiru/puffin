import type { ActionType } from "@/app/ticket-queue/_shared/action-types";
import {
	isTicketCategory,
	todayIsoDate,
	type BriefingItem,
	type MatchedBriefingFact,
} from "./types";

const BRIEFING_ACTIONS = new Set<ActionType>([
	"send_info_reply",
	"send_tracking_info",
	"other",
]);

/** Refunds, replacements, cancels, and escalations keep their own templates. */
export function actionAcceptsBriefingDraft(
	action: ActionType | null | undefined,
): boolean {
	return action == null || BRIEFING_ACTIONS.has(action);
}

export function lineItemLabels(items: Array<{
	name?: string | null;
	title?: string | null;
	sku?: string | null;
}>): string[] {
	const labels = new Set<string>();
	for (const item of items) {
		for (const value of [item.name, item.title, item.sku]) {
			const label = value?.trim();
			if (label) labels.add(label);
		}
	}
	return [...labels];
}

/**
 * Active items whose review date is still today or later, whose category
 * matches, and whose product names are on the order. An item with no product
 * names applies to every order in its categories.
 */
export function matchBriefingItems(
	items: readonly BriefingItem[],
	input: {
		category: string | null;
		lineItemNames: readonly string[];
		today?: string;
	},
): MatchedBriefingFact[] {
	if (!input.category || !isTicketCategory(input.category)) return [];
	const today = input.today ?? todayIsoDate();
	const names = new Set(input.lineItemNames.map((name) => name.toLowerCase()));
	const facts: MatchedBriefingFact[] = [];

	for (const item of items) {
		if (item.status !== "active") continue;
		if (item.reviewBy < today) continue;
		if (!item.categories.includes(input.category)) continue;
		if (item.matchTitles.length === 0) {
			facts.push({
				id: item.id,
				summary: item.summary,
				customerMessage: item.customerMessage,
				reviewBy: item.reviewBy,
				matchedLineItems: [],
				categoryWide: true,
			});
			continue;
		}
		const matched = item.matchTitles.filter((title) => names.has(title.toLowerCase()));
		if (!matched.length) continue;
		facts.push({
			id: item.id,
			summary: item.summary,
			customerMessage: item.customerMessage,
			reviewBy: item.reviewBy,
			matchedLineItems: matched,
			categoryWide: false,
		});
	}

	return facts;
}
