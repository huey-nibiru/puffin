import { fromZonedTime } from "date-fns-tz";
import { describe, expect, it } from "vitest";
import {
	DEFAULT_SCHEDULE,
	businessDurationMs,
	type WeeklySchedule,
} from "./business-hours";

const tz = "America/New_York";

function at(local: string) {
	return fromZonedTime(local, tz);
}

describe("businessDurationMs", () => {
	it("counts only weekday hours and skips the weekend", () => {
		const start = at("2026-12-04T16:00:00");
		const end = at("2026-12-07T10:00:00");
		expect(businessDurationMs(start, end, DEFAULT_SCHEDULE, tz)).toBe(2 * 60 * 60 * 1000);
		expect(businessDurationMs(at("2026-12-05T10:00:00"), at("2026-12-05T12:00:00"), DEFAULT_SCHEDULE, tz)).toBe(0);
	});

	it("covers overnight windows and holidays", () => {
		const schedule: WeeklySchedule = {
			...DEFAULT_SCHEDULE,
			fri: [{ start: "22:00", end: "02:00" }],
			mon: [],
			tue: [],
			wed: [],
			thu: [],
		};
		const start = at("2026-12-04T23:00:00");
		const end = at("2026-12-05T01:00:00");
		expect(businessDurationMs(start, end, schedule, tz)).toBe(2 * 60 * 60 * 1000);
		expect(businessDurationMs(start, end, schedule, tz, ["2026-12-04"])).toBe(0);
	});

	it("uses real elapsed time across DST", () => {
		const springStart = at("2026-03-08T00:00:00");
		const springEnd = at("2026-03-08T04:00:00");
		const schedule: WeeklySchedule = {
			...DEFAULT_SCHEDULE,
			sun: [{ start: "00:00", end: "04:00" }],
		};
		expect(businessDurationMs(springStart, springEnd, schedule, tz)).toBe(
			springEnd.getTime() - springStart.getTime(),
		);
		expect(springEnd.getTime() - springStart.getTime()).toBe(3 * 60 * 60 * 1000);

		const fallStart = at("2026-11-01T00:00:00");
		const fallEnd = at("2026-11-01T04:00:00");
		expect(businessDurationMs(fallStart, fallEnd, schedule, tz)).toBe(
			fallEnd.getTime() - fallStart.getTime(),
		);
	});
});
