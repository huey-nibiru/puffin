import type { ItemQuantitySelection } from "@/lib/shopify/line-quantity";
import { clampSelections, type NamedLine } from "@/lib/shopify/unit-selection";
import { namedUnitsFromEmail, type IntakeLine } from "@/lib/triage/damage-intake";

export function selectionsFromClassifier(
	raw: unknown,
	lines: NamedLine[],
	mode: "refund" | "replace",
): ItemQuantitySelection[] | null {
	if (!Array.isArray(raw)) return null;
	const parsed: ItemQuantitySelection[] = [];
	for (const entry of raw) {
		if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
		const index = (entry as { index?: unknown }).index;
		const quantity = (entry as { quantity?: unknown }).quantity;
		if (
			typeof index !== "number" ||
			!Number.isInteger(index) ||
			typeof quantity !== "number"
		) {
			continue;
		}
		parsed.push({ index, quantity });
	}
	const clamped = clampSelections(lines, parsed, mode);
	return clamped.length ? clamped : null;
}

export function selectionsFromEmailText(
	text: string,
	lines: IntakeLine[],
	namedLines: NamedLine[],
	mode: "refund" | "replace",
): ItemQuantitySelection[] | null {
	const named = namedUnitsFromEmail(text, lines);
	if (!named) return null;
	const clamped = clampSelections(namedLines, named, mode);
	return clamped.length ? clamped : null;
}

export function payloadForUnits(
	action: "issue_refund" | "issue_replacement",
	selections: ItemQuantitySelection[] | null,
): Record<string, unknown> {
	if (!selections?.length) {
		return action === "issue_refund"
			? { refundItemQuantities: [], refundItemIndexes: [] }
			: { replacementItemQuantities: [], replacementItemIndexes: [] };
	}
	const indexes = selections.map((entry) => entry.index);
	return action === "issue_refund"
		? { refundItemQuantities: selections, refundItemIndexes: indexes }
		: {
				replacementItemQuantities: selections,
				replacementItemIndexes: indexes,
			};
}
