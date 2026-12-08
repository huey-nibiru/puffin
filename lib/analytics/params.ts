import { z } from "zod";
import { DEFAULT_SCHEDULE, normalizeHolidays, normalizeSchedule, type WeeklySchedule } from "./business-hours";
import {
	inclusiveDays,
	isRealDate,
	MAX_RANGE_DAYS,
	resolveCompare,
	type CompareMode,
} from "./range";
import { emptyFilters, type ConversationStatus, type Filters, type MetricQuery } from "./types";

const STATUSES = ["open", "pending", "snoozed", "resolved"] as const;
const COMPARE = ["none", "previous_period", "previous_year", "previous_year_dow", "custom"] as const;

const schema = z.object({
	from: z.string(),
	to: z.string(),
	compare: z.enum(COMPARE).optional(),
	compareFrom: z.string().optional(),
	compareTo: z.string().optional(),
	businessHours: z.string().optional(),
	status: z.string().optional(),
	agent: z.string().optional(),
	inbox: z.string().optional(),
	label: z.string().optional(),
	csat: z.string().optional(),
	reason: z.string().optional(),
	metric: z.string().optional(),
});

export type AnalyticsParams = z.infer<typeof schema> & {
	filters: Filters;
	compareRange: { from: string; to: string } | null;
	businessHoursOn: boolean;
};

function list(value: string | undefined): string[] {
	if (!value) return [];
	return value
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean);
}

function dateError(label: string): string {
	return `${label} must be a real calendar date (YYYY-MM-DD).`;
}

export function parseAnalyticsParams(
	input: Record<string, string | undefined>,
): { ok: true; data: AnalyticsParams } | { ok: false; error: string } {
	const parsed = schema.safeParse(input);
	if (!parsed.success) return { ok: false, error: "Check the date range and filters." };
	const raw = parsed.data;
	if (!isRealDate(raw.from)) return { ok: false, error: dateError("Start date") };
	if (!isRealDate(raw.to)) return { ok: false, error: dateError("End date") };
	if (raw.to < raw.from) return { ok: false, error: "End date is before the start date." };
	const days = inclusiveDays(raw.from, raw.to);
	if (days > MAX_RANGE_DAYS) {
		return { ok: false, error: `Date ranges can cover at most ${MAX_RANGE_DAYS} days.` };
	}

	const mode = (raw.compare ?? "none") as CompareMode;
	let custom: { from: string; to: string } | undefined;
	if (mode === "custom" || raw.compareFrom || raw.compareTo) {
		if (!raw.compareFrom || !raw.compareTo) {
			return { ok: false, error: "A custom comparison needs a start and end date." };
		}
		if (!isRealDate(raw.compareFrom) || !isRealDate(raw.compareTo)) {
			return { ok: false, error: dateError("Comparison date") };
		}
		if (raw.compareTo < raw.compareFrom) {
			return { ok: false, error: "Comparison end date is before the start date." };
		}
		if (inclusiveDays(raw.compareFrom, raw.compareTo) > MAX_RANGE_DAYS) {
			return { ok: false, error: `Date ranges can cover at most ${MAX_RANGE_DAYS} days.` };
		}
		custom = { from: raw.compareFrom, to: raw.compareTo };
	}
	const compareMode: CompareMode = raw.compareFrom && raw.compareTo && mode === "none" ? "custom" : mode;
	const compareRange = resolveCompare(raw.from, raw.to, compareMode, custom);

	const statuses = list(raw.status);
	if (statuses.some((status) => !STATUSES.includes(status as ConversationStatus))) {
		return { ok: false, error: "Status filter has an unknown value." };
	}
	const csat = list(raw.csat).map((value) => Number(value));
	if (csat.some((value) => !Number.isInteger(value) || value < 1 || value > 5)) {
		return { ok: false, error: "CSAT filter must be stars from 1 to 5." };
	}

	const businessHoursOn = raw.businessHours === "1" || raw.businessHours === "true";
	return {
		ok: true,
		data: {
			...raw,
			compare: compareMode,
			filters: {
				status: statuses as ConversationStatus[],
				agent: list(raw.agent),
				inbox: list(raw.inbox),
				label: list(raw.label),
				csat,
				reason: list(raw.reason),
			},
			compareRange,
			businessHoursOn,
		},
	};
}

export function toMetricQuery(
	params: AnalyticsParams,
	tz: string,
	schedule: WeeklySchedule = DEFAULT_SCHEDULE,
	holidays: string[] = [],
): MetricQuery {
	return {
		from: params.from,
		to: params.to,
		tz,
		businessHours: params.businessHoursOn,
		schedule: normalizeSchedule(schedule),
		holidays: normalizeHolidays(holidays),
		filters: params.filters ?? emptyFilters(),
		compare: params.compareRange,
	};
}
