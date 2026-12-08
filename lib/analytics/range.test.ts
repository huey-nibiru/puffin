import { describe, expect, it } from "vitest";
import {
	inclusiveDays,
	presetLabel,
	resolveCompare,
	resolvePreset,
} from "./range";

const now = new Date("2026-12-07T15:00:00.000Z");
const tz = "America/New_York";

describe("date presets", () => {
	it("resolves rolling and calendar presets in the account timezone", () => {
		expect(resolvePreset("today", now, tz)).toEqual({
			from: "2026-12-07",
			to: "2026-12-07",
		});
		expect(resolvePreset("yesterday", now, tz)).toEqual({
			from: "2026-12-06",
			to: "2026-12-06",
		});
		expect(resolvePreset("last_7", now, tz)).toEqual({
			from: "2026-12-01",
			to: "2026-12-07",
		});
		expect(resolvePreset("last_365", now, tz)).toEqual({
			from: "2025-12-08",
			to: "2026-12-07",
		});
		expect(resolvePreset("last_week", now, tz)).toEqual({
			from: "2026-11-30",
			to: "2026-12-06",
		});
		expect(resolvePreset("last_month", now, tz)).toEqual({
			from: "2026-11-01",
			to: "2026-11-30",
		});
		expect(resolvePreset("last_quarter", now, tz)).toEqual({
			from: "2026-07-01",
			to: "2026-09-30",
		});
		expect(resolvePreset("last_year", now, tz)).toEqual({
			from: "2025-01-01",
			to: "2025-12-31",
		});
		expect(resolvePreset("week_to_date", now, tz)).toEqual({
			from: "2026-12-07",
			to: "2026-12-07",
		});
		expect(resolvePreset("month_to_date", now, tz)).toEqual({
			from: "2026-12-01",
			to: "2026-12-07",
		});
		expect(resolvePreset("quarter_to_date", now, tz)).toEqual({
			from: "2026-10-01",
			to: "2026-12-07",
		});
		expect(resolvePreset("year_to_date", now, tz)).toEqual({
			from: "2026-01-01",
			to: "2026-12-07",
		});
		expect(inclusiveDays("2025-12-07", "2026-12-07")).toBe(366);
		expect(presetLabel("2026-12-01", "2026-12-07", now, tz)).toBe("Last 7 days");
	});

	it("resolves comparison ranges from the selected period", () => {
		expect(resolveCompare("2026-12-01", "2026-12-07", "previous_period")).toEqual({
			from: "2026-11-24",
			to: "2026-11-30",
		});
		expect(resolveCompare("2026-12-01", "2026-12-07", "previous_year")).toEqual({
			from: "2025-12-01",
			to: "2025-12-07",
		});
		expect(resolveCompare("2026-12-01", "2026-12-07", "previous_year_dow")).toEqual({
			from: "2025-12-02",
			to: "2025-12-08",
		});
		expect(resolveCompare("2026-12-01", "2026-12-07", "none")).toBeNull();
	});
});
