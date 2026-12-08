import { formatInTimeZone } from "date-fns-tz";

export const MAX_RANGE_DAYS = 366;

export function isRealDate(iso: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
	const [year, month, day] = iso.split("-").map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}

export function addCalendarDays(iso: string, days: number): string {
	const [year, month, day] = iso.split("-").map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	date.setUTCDate(date.getUTCDate() + days);
	return date.toISOString().slice(0, 10);
}

export function addCalendarMonths(iso: string, months: number): string {
	const [year, month, day] = iso.split("-").map(Number);
	const target = new Date(Date.UTC(year, month - 1 + months, 1));
	const last = new Date(
		Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
	).getUTCDate();
	const clamped = Math.min(day, last);
	const date = new Date(
		Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), clamped),
	);
	return date.toISOString().slice(0, 10);
}

export function inclusiveDays(from: string, to: string): number {
	const [y1, m1, d1] = from.split("-").map(Number);
	const [y2, m2, d2] = to.split("-").map(Number);
	const start = Date.UTC(y1, m1 - 1, d1);
	const end = Date.UTC(y2, m2 - 1, d2);
	return Math.round((end - start) / 86_400_000) + 1;
}

export function weekdayIndex(iso: string): number {
	const [year, month, day] = iso.split("-").map(Number);
	return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function todayInZone(now: Date, tz: string): string {
	return formatInTimeZone(now, tz, "yyyy-MM-dd");
}

export function eachDay(from: string, to: string): string[] {
	const days: string[] = [];
	let cursor = from;
	while (cursor <= to && days.length <= MAX_RANGE_DAYS) {
		days.push(cursor);
		cursor = addCalendarDays(cursor, 1);
	}
	return days;
}

export type PresetId =
	| "today"
	| "yesterday"
	| "last_7"
	| "last_14"
	| "last_30"
	| "last_90"
	| "last_365"
	| "last_12_months"
	| "last_week"
	| "last_month"
	| "last_quarter"
	| "last_year"
	| "week_to_date"
	| "month_to_date"
	| "quarter_to_date"
	| "year_to_date";

export const PRESET_GROUPS: { id: PresetId; label: string }[][] = [
	[
		{ id: "today", label: "Today" },
		{ id: "yesterday", label: "Yesterday" },
	],
	[
		{ id: "last_7", label: "Last 7 days" },
		{ id: "last_14", label: "Last 14 days" },
		{ id: "last_30", label: "Last 30 days" },
		{ id: "last_90", label: "Last 90 days" },
		{ id: "last_365", label: "Last 365 days" },
		{ id: "last_12_months", label: "Last 12 months" },
	],
	[
		{ id: "last_week", label: "Last week" },
		{ id: "last_month", label: "Last month" },
		{ id: "last_quarter", label: "Last quarter" },
		{ id: "last_year", label: "Last year" },
	],
	[
		{ id: "week_to_date", label: "Week to date" },
		{ id: "month_to_date", label: "Month to date" },
		{ id: "quarter_to_date", label: "Quarter to date" },
		{ id: "year_to_date", label: "Year to date" },
	],
];

function monthEnd(year: number, month: number): string {
	const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
	return `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
}

export function resolvePreset(
	preset: PresetId,
	now: Date,
	tz: string,
): { from: string; to: string } {
	const today = todayInZone(now, tz);
	const [year, month] = today.split("-").map(Number);
	const dow = weekdayIndex(today);
	const sinceMonday = (dow + 6) % 7;
	const thisMonday = addCalendarDays(today, -sinceMonday);

	switch (preset) {
		case "today":
			return { from: today, to: today };
		case "yesterday": {
			const day = addCalendarDays(today, -1);
			return { from: day, to: day };
		}
		case "last_7":
			return { from: addCalendarDays(today, -6), to: today };
		case "last_14":
			return { from: addCalendarDays(today, -13), to: today };
		case "last_30":
			return { from: addCalendarDays(today, -29), to: today };
		case "last_90":
			return { from: addCalendarDays(today, -89), to: today };
		case "last_365":
			return { from: addCalendarDays(today, -364), to: today };
		case "last_12_months":
			return { from: addCalendarMonths(today, -12), to: today };
		case "last_week":
			return {
				from: addCalendarDays(thisMonday, -7),
				to: addCalendarDays(thisMonday, -1),
			};
		case "last_month": {
			const previous = month === 1 ? 12 : month - 1;
			const previousYear = month === 1 ? year - 1 : year;
			return {
				from: `${previousYear}-${String(previous).padStart(2, "0")}-01`,
				to: monthEnd(previousYear, previous),
			};
		}
		case "last_quarter": {
			const quarter = Math.floor((month - 1) / 3);
			const previousQuarter = quarter === 0 ? 3 : quarter - 1;
			const previousYear = quarter === 0 ? year - 1 : year;
			const startMonth = previousQuarter * 3 + 1;
			return {
				from: `${previousYear}-${String(startMonth).padStart(2, "0")}-01`,
				to: monthEnd(previousYear, startMonth + 2),
			};
		}
		case "last_year":
			return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
		case "week_to_date":
			return { from: thisMonday, to: today };
		case "month_to_date":
			return { from: `${year}-${String(month).padStart(2, "0")}-01`, to: today };
		case "quarter_to_date": {
			const startMonth = Math.floor((month - 1) / 3) * 3 + 1;
			return {
				from: `${year}-${String(startMonth).padStart(2, "0")}-01`,
				to: today,
			};
		}
		case "year_to_date":
			return { from: `${year}-01-01`, to: today };
		default:
			return { from: addCalendarDays(today, -6), to: today };
	}
}

export function presetLabel(from: string, to: string, now: Date, tz: string): string {
	for (const group of PRESET_GROUPS) {
		for (const preset of group) {
			const range = resolvePreset(preset.id, now, tz);
			if (range.from === from && range.to === to) return preset.label;
		}
	}
	return `${formatPretty(from)} – ${formatPretty(to)}`;
}

export function formatPretty(iso: string): string {
	const [year, month, day] = iso.split("-").map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
		timeZone: "UTC",
	}).format(date);
}

export type CompareMode =
	| "none"
	| "previous_period"
	| "previous_year"
	| "previous_year_dow"
	| "custom";

export function resolveCompare(
	from: string,
	to: string,
	mode: CompareMode,
	custom?: { from: string; to: string },
): { from: string; to: string } | null {
	if (mode === "none") return null;
	if (mode === "custom") return custom ?? null;
	if (mode === "previous_period") {
		const days = inclusiveDays(from, to);
		const previousTo = addCalendarDays(from, -1);
		return { from: addCalendarDays(previousTo, -(days - 1)), to: previousTo };
	}
	if (mode === "previous_year") {
		return { from: addCalendarMonths(from, -12), to: addCalendarMonths(to, -12) };
	}
	return { from: addCalendarDays(from, -364), to: addCalendarDays(to, -364) };
}

export function isValidTimeZone(tz: string): boolean {
	try {
		Intl.DateTimeFormat("en-US", { timeZone: tz });
		return true;
	} catch {
		return false;
	}
}
