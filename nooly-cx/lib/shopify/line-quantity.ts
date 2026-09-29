/** Units of one order line included in a refund or replacement. */
export type ItemQuantitySelection = {
	index: number;
	quantity: number;
};

/**
 * Units Shopify will still refund. `refundableQuantity` drops as refunds are
 * recorded; `currentQuantity` drops when units are removed from the order.
 */
export function refundableUnitCount(item: {
	quantity: number;
	currentQuantity?: number | null;
	refundableQuantity?: number | null;
}): number {
	const ordered = item.quantity > 0 ? item.quantity : 0;
	const current =
		typeof item.currentQuantity === "number" ? item.currentQuantity : ordered;
	const refundable =
		typeof item.refundableQuantity === "number"
			? item.refundableQuantity
			: ordered;
	return Math.max(0, Math.min(ordered, refundable, current));
}

export function clampUnitQuantity(requested: number, max: number): number {
	if (!Number.isFinite(requested) || max <= 0) return 0;
	const quantity = Math.floor(requested);
	if (quantity <= 0) return 0;
	return Math.min(quantity, max);
}

export function parseItemQuantitySelections(
	payload: unknown,
	key: "refundItemQuantities" | "replacementItemQuantities",
	itemCount: number,
): ItemQuantitySelection[] | null {
	if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
		return null;
	}
	const raw = (payload as Record<string, unknown>)[key];
	if (!Array.isArray(raw)) return null;

	const byIndex = new Map<number, number>();
	for (const entry of raw) {
		if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
		const index = (entry as { index?: unknown }).index;
		const quantity = (entry as { quantity?: unknown }).quantity;
		if (
			typeof index !== "number" ||
			!Number.isInteger(index) ||
			index < 0 ||
			index >= itemCount ||
			typeof quantity !== "number" ||
			!Number.isInteger(quantity) ||
			quantity <= 0
		) {
			continue;
		}
		byIndex.set(index, quantity);
	}

	return [...byIndex.entries()]
		.sort((a, b) => a[0] - b[0])
		.map(([index, quantity]) => ({ index, quantity }));
}
