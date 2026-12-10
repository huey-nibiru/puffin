import { z } from "zod";
import {
	DEFAULT_SCHEDULE,
	normalizeSchedule,
	type WeeklySchedule,
} from "@/lib/analytics/business-hours";

export const DEFAULT_CSAT_MESSAGE =
	"<p>Hi {{contact.first_name}},</p><p>Feedback from our customers helps us know when we're hitting home runs or missing the mark.</p><p>Do you have 1 minute to rate our service today?</p>";

export const RATING_PLACEHOLDERS = ["Poor", "Fair", "Average", "Good", "Excellent"] as const;

export const QUERY_VARIABLES = ["rating", "email", "name", "conversation_id"] as const;
export type QueryVariable = (typeof QUERY_VARIABLES)[number];

export type QueryParam = {
	key: string;
	value: string;
	variable: "" | QueryVariable;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
const HEX = /^#[0-9a-fA-F]{6}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isEmail(value: string): boolean {
	return EMAIL.test(value.trim());
}

export function isDomain(value: string): boolean {
	return DOMAIN.test(value.trim());
}

export function isHttpsUrl(value: string): boolean {
	try {
		const url = new URL(value.trim());
		return url.protocol === "https:";
	} catch {
		return false;
	}
}

const queryParamSchema = z.object({
	key: z.string().trim().max(80),
	value: z.string().max(500),
	variable: z.union([z.literal(""), z.enum(QUERY_VARIABLES)]),
});

const intervalSchema = z.object({
	start: z.string().regex(TIME),
	end: z.string().regex(TIME),
});

const scheduleSchema = z.object({
	sun: z.array(intervalSchema),
	mon: z.array(intervalSchema),
	tue: z.array(intervalSchema),
	wed: z.array(intervalSchema),
	thu: z.array(intervalSchema),
	fri: z.array(intervalSchema),
	sat: z.array(intervalSchema),
});

export const inboxFormObject = z.object({
		name: z.string().trim().min(1, "Inbox name is required").max(80, "Use 80 characters or fewer"),
		outgoingPaused: z.boolean(),
		senderNameType: z.enum(["friendly", "professional"]),
		bccEmail: z
			.string()
			.trim()
			.refine((value) => value === "" || isEmail(value), "Enter a valid email"),
		addBusinessName: z.boolean(),
		agentSignaturesEnabled: z.boolean(),
		aiSignatureEnabled: z.boolean(),
		aiSignature: z.string().max(4000),
		memberIds: z.array(z.string().uuid()),
		autoAssignment: z.boolean(),
		reassignReopenedOffline: z.boolean(),
		businessHoursEnabled: z.boolean(),
		timezone: z.string().trim().min(1).max(64),
		schedule: scheduleSchema,
		outOfHoursMessage: z.string().max(20000),
		mergeDuplicateEmails: z.boolean(),
		csatEnabled: z.boolean(),
		logoUrl: z.string().max(2000),
		brandColor: z
			.string()
			.trim()
			.refine((value) => value === "" || HEX.test(value), "Use a color like #000000"),
		header: z.string().trim().max(120),
		messageHtml: z.string().max(20000),
		ratingWords: z.tuple([
			z.string().trim().max(40),
			z.string().trim().max(40),
			z.string().trim().max(40),
			z.string().trim().max(40),
			z.string().trim().max(40),
		]),
		sendingDelayMinutes: z.number().int().min(0).max(10080),
		reviewRoutingEnabled: z.boolean(),
		positiveRedirectUrl: z.string().trim().max(2000),
		positiveQueryParams: z.array(queryParamSchema).max(20),
		negativeRedirectUrl: z.string().trim().max(2000),
		negativeQueryParams: z.array(queryParamSchema).max(20),
		ratingChangeWindowMinutes: z.number().int().min(0).max(1440),
		allowedLabelIds: z.array(z.string().uuid()),
		excludedSenders: z.string().max(8000),
		storeId: z.string(),
	});

export const inboxFormSchema = inboxFormObject.superRefine((value, ctx) => {
		const lines = value.excludedSenders
			.split("\n")
			.map((line) => line.trim())
			.filter(Boolean);
		for (const line of lines) {
			if (!isEmail(line) && !isDomain(line)) {
				ctx.addIssue({
					code: "custom",
					path: ["excludedSenders"],
					message: `“${line}” must be an email or a domain`,
				});
				break;
			}
		}
		if (!value.reviewRoutingEnabled) return;
		if (!isHttpsUrl(value.positiveRedirectUrl)) {
			ctx.addIssue({
				code: "custom",
				path: ["positiveRedirectUrl"],
				message: "Enter a valid https URL",
			});
		}
		if (value.negativeRedirectUrl && !isHttpsUrl(value.negativeRedirectUrl)) {
			ctx.addIssue({
				code: "custom",
				path: ["negativeRedirectUrl"],
				message: "Enter a valid https URL",
			});
		}
	});

export type InboxFormValues = z.infer<typeof inboxFormObject>;

export function emptyInboxForm(name = "New inbox"): InboxFormValues {
	return {
		name,
		outgoingPaused: false,
		senderNameType: "friendly",
		bccEmail: "",
		addBusinessName: false,
		agentSignaturesEnabled: true,
		aiSignatureEnabled: true,
		aiSignature: "",
		memberIds: [],
		autoAssignment: false,
		reassignReopenedOffline: false,
		businessHoursEnabled: false,
		timezone: "America/New_York",
		schedule: DEFAULT_SCHEDULE,
		outOfHoursMessage: "",
		mergeDuplicateEmails: false,
		csatEnabled: false,
		logoUrl: "",
		brandColor: "",
		header: "",
		messageHtml: DEFAULT_CSAT_MESSAGE,
		ratingWords: ["", "", "", "", ""],
		sendingDelayMinutes: 0,
		reviewRoutingEnabled: false,
		positiveRedirectUrl: "",
		positiveQueryParams: [],
		negativeRedirectUrl: "",
		negativeQueryParams: [],
		ratingChangeWindowMinutes: 10,
		allowedLabelIds: [],
		excludedSenders: "",
		storeId: "",
	};
}

export function excludedSenderList(value: string): string[] {
	return value
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);
}

function asQueryParams(value: unknown): QueryParam[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((item) => {
		const parsed = queryParamSchema.safeParse(item);
		return parsed.success ? [parsed.data] : [];
	});
}

function asWords(value: unknown): InboxFormValues["ratingWords"] {
	const list = Array.isArray(value) ? value.map((item) => String(item ?? "")) : [];
	return [list[0] ?? "", list[1] ?? "", list[2] ?? "", list[3] ?? "", list[4] ?? ""];
}

export function formFromParts(input: {
	name: string;
	outgoingPaused: boolean;
	senderNameType: string;
	bccEmail: string | null;
	addBusinessName: boolean;
	agentSignaturesEnabled: boolean;
	aiSignatureEnabled: boolean;
	aiSignature: string | null;
	memberIds: string[];
	autoAssignment: boolean;
	reassignReopenedOffline: boolean;
	mergeDuplicateEmails: boolean;
	storeId: string | null;
	hours: {
		enabled: boolean;
		timezone: string;
		schedule: unknown;
		outOfHoursMessage: string;
	} | null;
	csat: {
		enabled: boolean;
		logoUrl: string | null;
		brandColor: string | null;
		header: string | null;
		messageHtml: string;
		ratingWords: unknown;
		sendingDelayMinutes: number;
		ratingChangeWindowMinutes: number;
		reviewRoutingEnabled: boolean;
		positiveRedirectUrl: string | null;
		positiveQueryParams: unknown;
		negativeRedirectUrl: string | null;
		negativeQueryParams: unknown;
		allowedLabelIds: string[] | null;
		excludedSenders: string[] | null;
	} | null;
}): InboxFormValues {
	const base = emptyInboxForm(input.name);
	return {
		...base,
		name: input.name,
		outgoingPaused: input.outgoingPaused,
		senderNameType: input.senderNameType === "professional" ? "professional" : "friendly",
		bccEmail: input.bccEmail ?? "",
		addBusinessName: input.addBusinessName,
		agentSignaturesEnabled: input.agentSignaturesEnabled,
		aiSignatureEnabled: input.aiSignatureEnabled,
		aiSignature: input.aiSignature ?? "",
		memberIds: input.memberIds,
		autoAssignment: input.autoAssignment,
		reassignReopenedOffline: input.reassignReopenedOffline,
		mergeDuplicateEmails: input.mergeDuplicateEmails,
		storeId: input.storeId ?? "",
		businessHoursEnabled: input.hours?.enabled ?? false,
		timezone: input.hours?.timezone || "America/New_York",
		schedule: normalizeSchedule(input.hours?.schedule ?? DEFAULT_SCHEDULE) as WeeklySchedule,
		outOfHoursMessage: input.hours?.outOfHoursMessage ?? "",
		csatEnabled: input.csat?.enabled ?? false,
		logoUrl: input.csat?.logoUrl ?? "",
		brandColor: input.csat?.brandColor ?? "",
		header: input.csat?.header ?? "",
		messageHtml: input.csat?.messageHtml || DEFAULT_CSAT_MESSAGE,
		ratingWords: asWords(input.csat?.ratingWords),
		sendingDelayMinutes: input.csat?.sendingDelayMinutes ?? 0,
		reviewRoutingEnabled: input.csat?.reviewRoutingEnabled ?? false,
		positiveRedirectUrl: input.csat?.positiveRedirectUrl ?? "",
		positiveQueryParams: asQueryParams(input.csat?.positiveQueryParams),
		negativeRedirectUrl: input.csat?.negativeRedirectUrl ?? "",
		negativeQueryParams: asQueryParams(input.csat?.negativeQueryParams),
		ratingChangeWindowMinutes: input.csat?.ratingChangeWindowMinutes ?? 10,
		allowedLabelIds: input.csat?.allowedLabelIds ?? [],
		excludedSenders: (input.csat?.excludedSenders ?? []).join("\n"),
	};
}

export type FieldChange = { field: string; old: unknown; new: unknown };

const TRACKED: (keyof InboxFormValues)[] = [
	"name",
	"outgoingPaused",
	"senderNameType",
	"bccEmail",
	"addBusinessName",
	"agentSignaturesEnabled",
	"aiSignatureEnabled",
	"aiSignature",
	"memberIds",
	"autoAssignment",
	"reassignReopenedOffline",
	"businessHoursEnabled",
	"timezone",
	"schedule",
	"outOfHoursMessage",
	"mergeDuplicateEmails",
	"csatEnabled",
	"logoUrl",
	"brandColor",
	"header",
	"messageHtml",
	"ratingWords",
	"sendingDelayMinutes",
	"reviewRoutingEnabled",
	"positiveRedirectUrl",
	"positiveQueryParams",
	"negativeRedirectUrl",
	"negativeQueryParams",
	"ratingChangeWindowMinutes",
	"allowedLabelIds",
	"excludedSenders",
	"storeId",
];

export function diffInboxForm(before: InboxFormValues, after: InboxFormValues): FieldChange[] {
	const changes: FieldChange[] = [];
	for (const field of TRACKED) {
		const oldValue = before[field];
		const newValue = after[field];
		if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
			changes.push({ field, old: oldValue, new: newValue });
		}
	}
	return changes;
}

export function applyInboxPatch(current: InboxFormValues, patch: unknown): InboxFormValues {
	const partial = inboxFormObject.partial().parse(patch);
	return inboxFormSchema.parse({ ...current, ...partial });
}

export function saveButtonState(input: { dirty: boolean; saving: boolean }): {
	disabled: boolean;
	pending: boolean;
} {
	return { disabled: input.saving || !input.dirty, pending: input.saving };
}

export function firstName(name: string | null | undefined): string {
	const trimmed = name?.trim() ?? "";
	if (!trimmed) return "Agent";
	return trimmed.split(/\s+/)[0] ?? "Agent";
}
