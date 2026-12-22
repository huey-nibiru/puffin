import { describe, expect, it } from "vitest";
import { clampMatchConfidence, pickMatchedOrderId } from "./match-ticket-order";

describe("pickMatchedOrderId", () => {
	const candidates = ["111", "222"];

	it("keeps an id that is in the customer history", () => {
		expect(pickMatchedOrderId(candidates, "222")).toBe("222");
	});

	it("drops an invented id", () => {
		expect(pickMatchedOrderId(candidates, "999")).toBeNull();
	});

	it("drops a missing id", () => {
		expect(pickMatchedOrderId(candidates, undefined)).toBeNull();
	});
});

describe("clampMatchConfidence", () => {
	it("keeps a value inside 0-1", () => {
		expect(clampMatchConfidence(0.82)).toBe(0.82);
	});

	it("clamps out-of-range numbers", () => {
		expect(clampMatchConfidence(1.4)).toBe(1);
		expect(clampMatchConfidence(-0.2)).toBe(0);
	});

	it("drops non-numeric values", () => {
		expect(clampMatchConfidence("0.9")).toBeNull();
	});
});
