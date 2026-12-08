import { describe, expect, it } from "vitest";
import { parseAnalyticsParams } from "./params";

describe("analytics query params", () => {
	it("parses a valid range, comparison, business hours, and filters", () => {
		const parsed = parseAnalyticsParams({
			from: "2026-12-01",
			to: "2026-12-07",
			compare: "previous_period",
			businessHours: "1",
			status: "open,pending",
			agent: "12",
			csat: "4,5",
		});
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		expect(parsed.data.businessHoursOn).toBe(true);
		expect(parsed.data.filters.status).toEqual(["open", "pending"]);
		expect(parsed.data.filters.csat).toEqual([4, 5]);
		expect(parsed.data.compareRange).toEqual({ from: "2026-11-24", to: "2026-11-30" });
	});

	it("rejects an impossible date, a bad filter, and a range over 366 days", () => {
		expect(parseAnalyticsParams({ from: "2026-02-31", to: "2026-03-01" }).ok).toBe(false);
		expect(parseAnalyticsParams({ from: "2026-12-01", to: "2026-12-07", status: "archived" }).ok).toBe(false);
		expect(parseAnalyticsParams({ from: "2026-12-01", to: "2026-12-07", csat: "6" }).ok).toBe(false);
		const tooLong = parseAnalyticsParams({ from: "2025-01-01", to: "2026-02-01" });
		expect(tooLong.ok).toBe(false);
		if (!tooLong.ok) expect(tooLong.error).toMatch(/366/);
	});
});
