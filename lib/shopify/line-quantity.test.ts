import { describe, expect, it } from "vitest";
import {
	clampUnitQuantity,
	parseItemQuantitySelections,
	refundableUnitCount,
} from "./line-quantity";
import {
	amountFromPartialUnits,
	quantitiesFromStored,
	selectedUnitCount,
} from "./unit-selection";

describe("quantity parse and clamp", () => {
	it("clamps requested units to the remaining cap", () => {
		expect(clampUnitQuantity(3, 2)).toBe(2);
		expect(clampUnitQuantity(0, 2)).toBe(0);
		expect(clampUnitQuantity(1.8, 2)).toBe(1);
	});

	it("parses stored unit selections and drops invalid rows", () => {
		expect(
			parseItemQuantitySelections(
				{
					refundItemQuantities: [
						{ index: 0, quantity: 1 },
						{ index: 9, quantity: 1 },
						{ index: 1, quantity: 0 },
					],
				},
				"refundItemQuantities",
				2,
			),
		).toEqual([{ index: 0, quantity: 1 }]);
	});

	it("uses refundable units as the refund cap", () => {
		expect(
			refundableUnitCount({
				quantity: 2,
				currentQuantity: 2,
				refundableQuantity: 1,
			}),
		).toBe(1);
	});
});

describe("missing quantities", () => {
	const items = [
		{ index: 0, item: { name: "Peach Cobbler", quantity: 2 } },
		{ index: 1, item: { name: "Pump", quantity: 1 } },
	];

	it("does not default missing quantities to every remaining unit", () => {
		expect(quantitiesFromStored(null, null, items, "replace")).toEqual({});
		expect(selectedUnitCount({})).toBe(0);
	});

	it("keeps a stored partial selection", () => {
		expect(
			quantitiesFromStored(
				[0],
				[{ index: 0, quantity: 1 }],
				items,
				"replace",
			),
		).toEqual({ 0: 1 });
	});
});

describe("amount from partial units", () => {
	it("prorates a line by selected units", () => {
		expect(
			amountFromPartialUnits({ quantity: 2, price: 37.9 }, 1),
		).toBe(18.95);
	});
});
