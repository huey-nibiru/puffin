import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { addCalendarDays } from "./range";

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type TimeWindow = { start: string; end: string };
export type WeeklySchedule = Record<Weekday, TimeWindow[]>;

export const DEFAULT_SCHEDULE: WeeklySchedule = {
	sun: [],
	mon: [{ start: "09:00", end: "17:00" }],
	tue: [{ start: "09:00", end: "17:00" }],
	wed: [{ start: "09:00", end: "17:00" }],
	thu: [{ start: "09:00", end: "17:00" }],
	fri: [{ start: "09:00", end: "17:00" }],
	sat: [],
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function normalizeSchedule(value: unknown): WeeklySchedule {
	const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
	const schedule = {} as WeeklySchedule;
	for (const day of WEEKDAYS) {
		const windows = Array.isArray(source[day]) ? source[day] : [];
		schedule[day] = windows.flatMap((window) => {
			if (!window || typeof window !== "object") return [];
			const start = String((window as TimeWindow).start ?? "");
			const end = String((window as TimeWindow).end ?? "");
			if (!TIME.test(start) || !TIME.test(end) || start === end) return [];
			return [{ start, end }];
		});
	}
	return schedule;
}

export function normalizeHolidays(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter(
		(day): day is string => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day),
	);
}

function weekdayName(isoDate: string): Weekday {
	const [year, month, day] = isoDate.split("-").map(Number);
	return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

function zoned(isoDate: string, time: string, tz: string): Date {
	return fromZonedTime(`${isoDate}T${time}:00`, tz);
}

/**
 * Elapsed milliseconds inside the weekly schedule, in the account timezone.
 * A window whose end is earlier than its start runs past midnight.
 * Holiday dates skip windows that start that day.
 */
export function businessDurationMs(
	start: Date,
	end: Date,
	schedule: WeeklySchedule,
	tz: string,
	holidays: string[] = [],
): number {
	if (!(start instanceof Date) || !(end instanceof Date)) return 0;
	if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
	if (end.getTime() <= start.getTime()) return 0;

	const closed = new Set(holidays);
	let total = 0;
	let day = formatInTimeZone(start, tz, "yyyy-MM-dd");
	const last = formatInTimeZone(end, tz, "yyyy-MM-dd");

	for (let guard = 0; guard < 400 && day <= last; guard += 1) {
		if (!closed.has(day)) {
			for (const window of schedule[weekdayName(day)] ?? []) {
				const windowStart = zoned(day, window.start, tz);
				const windowEnd =
					window.end > window.start
						? zoned(day, window.end, tz)
						: zoned(addCalendarDays(day, 1), window.end, tz);
				const low = Math.max(windowStart.getTime(), start.getTime());
				const high = Math.min(windowEnd.getTime(), end.getTime());
				if (high > low) total += high - low;
			}
		}
		day = addCalendarDays(day, 1);
	}
	return total;
}
