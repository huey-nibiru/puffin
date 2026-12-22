import {
	clampUnitQuantity,
	refundableUnitCount,
	type ItemQuantitySelection,
} from "@/lib/shopify/line-quantity";

export type NamedLine = {
	name?: string | null;
	title?: string | null;
	quantity: number;
	currentQuantity?: number | null;
	refundableQuantity?: number | null;
	price?: number | string | null;
};

export function quantitiesFromStored(
	storedIndexes: number[] | null,
	storedQuantities: ItemQuantitySelection[] | null,
	items: Array<{ item: NamedLine; index: number }>,
	mode: "refund" | "replace",
): Record<number, number> {
	const next: Record<number, number> = {};
	if (storedQuantities) {
		for (const entry of storedQuantities) {
			const item = items.find((row) => row.index === entry.index)?.item;
			if (!item) continue;
			const max = capFor(item, mode);
			const quantity = clampUnitQuantity(entry.quantity, max);
			if (quantity > 0) next[entry.index] = quantity;
		}
		return next;
	}
	if (storedIndexes) {
		for (const index of storedIndexes) {
			const item = items.find((row) => row.index === index)?.item;
			if (!item) continue;
			const max = capFor(item, mode);
			if (max > 0) next[index] = max;
		}
		return next;
	}
	return next;
}

export function selectedUnitCount(
	quantities: Record<number, number> | ItemQuantitySelection[] | null,
): number {
	if (!quantities) return 0;
	if (Array.isArray(quantities)) {
		return quantities.reduce((sum, entry) => sum + Math.max(0, entry.quantity), 0);
	}
	return Object.values(quantities).reduce(
		(sum, quantity) => sum + Math.max(0, quantity),
		0,
	);
}

export function hasStoredUnitSelection(
	quantities: ItemQuantitySelection[] | null,
): boolean {
	return selectedUnitCount(quantities) > 0;
}

export function formatUnitRemark(
	mode: "refund" | "replace",
	lines: Array<{ name: string; quantity: number }>,
): string {
	const named = lines
		.filter((line) => line.quantity > 0)
		.map((line) => `${line.quantity}× ${line.name}`)
		.join(", ");
	if (!named) {
		return mode === "refund" ? "Refund selected units" : "Replace selected units";
	}
	return mode === "refund" ? `Refund ${named}` : `Replace ${named}`;
}

export function amountFromPartialUnits(
	item: NamedLine,
	units: number,
): number {
	const ordered = item.quantity > 0 ? item.quantity : 0;
	const price = parseLinePrice(item.price);
	if (ordered <= 0 || units <= 0) return 0;
	return Math.round(((price * units) / ordered) * 100) / 100;
}

export function valueFromUnitSelections(
	lines: NamedLine[],
	quantities: ItemQuantitySelection[],
): number {
	return quantities.reduce((sum, entry) => {
		const item = lines[entry.index];
		if (!item) return sum;
		return sum + amountFromPartialUnits(item, entry.quantity);
	}, 0);
}

function parseLinePrice(value: number | string | null | undefined): number {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim()) {
		const amount = Number(value);
		return Number.isFinite(amount) ? amount : 0;
	}
	return 0;
}

export function clampSelections(
	lines: NamedLine[],
	selections: ItemQuantitySelection[],
	mode: "refund" | "replace",
): ItemQuantitySelection[] {
	const next: ItemQuantitySelection[] = [];
	for (const entry of selections) {
		const item = lines[entry.index];
		if (!item) continue;
		const quantity = clampUnitQuantity(entry.quantity, capFor(item, mode));
		if (quantity > 0) next.push({ index: entry.index, quantity });
	}
	return next;
}

function capFor(item: NamedLine, mode: "refund" | "replace"): number {
	if (mode === "replace") return Math.max(0, item.quantity);
	return refundableUnitCount(item);
}
