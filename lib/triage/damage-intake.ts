export const DAMAGE_PHOTO_STATUSES = [
	"missing_photo",
	"unusable_photo",
	"damage_visible",
	"not_damage",
	"needs_human",
] as const;

export type DamagePhotoStatus = (typeof DAMAGE_PHOTO_STATUSES)[number];

export type DamageIntakeNextStep =
	| "request_photo"
	| "ask_which_bottles"
	| "propose_replacement"
	| "propose_refund"
	| "escalate"
	| "none";

export type DamageIntakeState = {
	photoStatus: DamagePhotoStatus;
	reason: string;
	attachmentIds: string[];
	bottlesConfirmed: boolean;
	nextStep: DamageIntakeNextStep;
	reviewedAt: string;
	overriddenBy: string | null;
	overrideStatus: DamagePhotoStatus | null;
};

export type IntakeLine = {
	index: number;
	name: string;
	sku: string | null;
	quantity: number;
};

export type NamedUnit = {
	index: number;
	quantity: number;
};

const DAMAGE_WORDS =
	/\b(damaged|damage|broken|broke|leak(?:ed|ing)?|crush(?:ed)?|shatter(?:ed)?|crack(?:ed)?)\b/i;
const FILL_WORDS = /\b(fill(?:ed)?|short|low|half[- ]empty|not full)\b/i;
const REFUND_ASK = /\b(refund|money back|didn't like|did not like|hate(?:d)? the flavor)\b/i;

export function looksLikeDamage(text: string): boolean {
	return DAMAGE_WORDS.test(text) || FILL_WORDS.test(text);
}

export function customerAskedForRefund(text: string): boolean {
	return REFUND_ASK.test(text);
}

export function parseDamageIntake(value: unknown): DamageIntakeState | null {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const row = value as Record<string, unknown>;
	if (!isPhotoStatus(row.photoStatus)) return null;
	return {
		photoStatus: row.photoStatus,
		reason: typeof row.reason === "string" ? row.reason : "",
		attachmentIds: Array.isArray(row.attachmentIds)
			? row.attachmentIds.filter((id): id is string => typeof id === "string")
			: [],
		bottlesConfirmed: row.bottlesConfirmed === true,
		nextStep: isNextStep(row.nextStep) ? row.nextStep : "none",
		reviewedAt:
			typeof row.reviewedAt === "string"
				? row.reviewedAt
				: new Date(0).toISOString(),
		overriddenBy:
			typeof row.overriddenBy === "string" ? row.overriddenBy : null,
		overrideStatus: isPhotoStatus(row.overrideStatus)
			? row.overrideStatus
			: null,
	};
}

export function effectivePhotoStatus(
	intake: DamageIntakeState | null,
): DamagePhotoStatus | null {
	if (!intake) return null;
	return intake.overrideStatus ?? intake.photoStatus;
}

export function damageIntakeIncomplete(
	intake: DamageIntakeState | null,
): boolean {
	if (!intake) return true;
	const photo = effectivePhotoStatus(intake);
	if (photo !== "damage_visible") return true;
	return !intake.bottlesConfirmed;
}

export function namedUnitsFromEmail(
	text: string,
	lines: IntakeLine[],
): NamedUnit[] | null {
	const haystack = text.toLowerCase();
	const hits: NamedUnit[] = [];
	for (const line of lines) {
		const name = line.name.trim().toLowerCase();
		if (!name) continue;
		if (!haystack.includes(name) && !(line.sku && haystack.includes(line.sku.toLowerCase()))) {
			continue;
		}
		const quantity = quantityNearName(haystack, name, line.quantity);
		hits.push({ index: line.index, quantity });
	}
	if (!hits.length) return null;
	return hits;
}

export function orderUnitCount(lines: IntakeLine[]): number {
	return lines.reduce((sum, line) => sum + Math.max(0, line.quantity), 0);
}

export function decideDamageIntake(input: {
	emailText: string;
	photoStatus: DamagePhotoStatus;
	photoReason: string;
	attachmentIds: string[];
	lines: IntakeLine[];
	matchedOrder: boolean;
	now?: Date;
}): {
	intake: DamageIntakeState;
	namedUnits: NamedUnit[] | null;
	proposedAction: "send_info_reply" | "issue_replacement" | "issue_refund" | "escalate_to_human";
} {
	const named = namedUnitsFromEmail(input.emailText, input.lines);
	const units = orderUnitCount(input.lines);
	const singleUnit = input.matchedOrder && units === 1;
	const bottlesConfirmed = Boolean(
		named && named.length > 0 && (singleUnit || namedUnitsCoverClaim(named, input.emailText)),
	) || singleUnit;
	const photo = input.photoStatus;

	let nextStep: DamageIntakeNextStep = "none";
	let proposedAction:
		| "send_info_reply"
		| "issue_replacement"
		| "issue_refund"
		| "escalate_to_human" = "send_info_reply";

	if (photo === "needs_human") {
		nextStep = "escalate";
		proposedAction = "escalate_to_human";
	} else if (photo === "missing_photo" || photo === "unusable_photo") {
		nextStep = bottlesConfirmed || singleUnit ? "request_photo" : "ask_which_bottles";
		proposedAction = "send_info_reply";
	} else if (photo === "not_damage") {
		nextStep = "none";
		proposedAction = "send_info_reply";
	} else if (photo === "damage_visible") {
		if (!input.matchedOrder || (!bottlesConfirmed && !singleUnit)) {
			nextStep = "ask_which_bottles";
			proposedAction = "send_info_reply";
		} else if (customerAskedForRefund(input.emailText)) {
			nextStep = "propose_refund";
			proposedAction = "issue_refund";
		} else {
			nextStep = "propose_replacement";
			proposedAction = "issue_replacement";
		}
	}

	const confirmed =
		proposedAction === "issue_replacement" || proposedAction === "issue_refund";

	return {
		intake: {
			photoStatus: photo,
			reason: input.photoReason,
			attachmentIds: input.attachmentIds,
			bottlesConfirmed: confirmed || Boolean(singleUnit && photo === "damage_visible"),
			nextStep,
			reviewedAt: (input.now ?? new Date()).toISOString(),
			overriddenBy: null,
			overrideStatus: null,
		},
		namedUnits: confirmed
			? named ??
				(singleUnit && input.lines[0]
					? [{ index: input.lines[0].index, quantity: 1 }]
					: null)
			: named,
		proposedAction,
	};
}

export function whichBottlesDraft(input: {
	customerName: string | null;
	signature: string;
	lines: IntakeLine[];
	matchedOrder: boolean;
	needPhoto: boolean;
}): string {
	const first = firstName(input.customerName);
	const greeting = first ? `Hi ${first},` : "Hi,";
	const photoLine = input.needPhoto
		? "Please attach a photo of the damaged bottle or box."
		: "If you still have a photo, attach it in your reply.";

	if (!input.matchedOrder) {
		return [
			greeting,
			"",
			"Sorry about that. Which order is this, and which bottles broke? Please reply with the flavor and how many.",
			photoLine,
			"",
			input.signature,
		].join("\n");
	}

	const list = input.lines
		.map((line) => {
			const sku = line.sku ? ` (SKU ${line.sku})` : "";
			return `${line.name}${sku} × ${line.quantity}`;
		})
		.join("\n");

	return [
		greeting,
		"",
		"Sorry about that. Which bottles broke? Reply with the flavor and how many.",
		"",
		list,
		"",
		photoLine,
		"",
		input.signature,
	].join("\n");
}

export function photoRequestDraft(input: {
	customerName: string | null;
	signature: string;
	unusable: boolean;
}): string {
	const first = firstName(input.customerName);
	const greeting = first ? `Hi ${first},` : "Hi,";
	const ask = input.unusable
		? "The photo did not show the damage clearly. Can you send another photo of the bottle or box in good light?"
		: "Can you send a photo of the damaged bottle or box?";
	return [greeting, "", `Sorry about that. ${ask}`, "", input.signature].join(
		"\n",
	);
}

export function formatOrderLinesForIntake(
	lines: Array<{ name?: string | null; title?: string | null; sku?: string | null; quantity: number }>,
): IntakeLine[] {
	return lines
		.map((line, index) => ({
			index,
			name: (line.name || line.title || "").trim(),
			sku: line.sku?.trim() || null,
			quantity: line.quantity,
		}))
		.filter((line) => line.name);
}

function namedUnitsCoverClaim(named: NamedUnit[], text: string): boolean {
	if (named.length === 0) return false;
	if (/\b(\d+)\b/.test(text)) return true;
	return named.length > 0;
}

function quantityNearName(
	haystack: string,
	name: string,
	ordered: number,
): number {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const ofTotal = haystack.match(
		new RegExp(`(\\d+)\\s+of\\s+\\d+\\s+(?:the\\s+)?${escaped}`),
	);
	const before = haystack.match(
		new RegExp(`(\\d+)\\s+(?:of\\s+)?(?:the\\s+)?${escaped}`),
	);
	const after = haystack.match(new RegExp(`${escaped}[^\\d]{0,12}(\\d+)`));
	const raw = ofTotal?.[1] ?? before?.[1] ?? after?.[1];
	const parsed = raw ? Number(raw) : 1;
	if (!Number.isFinite(parsed) || parsed <= 0) return 1;
	return Math.min(Math.floor(parsed), Math.max(1, ordered));
}

function firstName(name: string | null): string | null {
	const value = name?.trim();
	if (!value) return null;
	return value.split(/\s+/)[0] ?? null;
}

function isPhotoStatus(value: unknown): value is DamagePhotoStatus {
	return (
		typeof value === "string" &&
		(DAMAGE_PHOTO_STATUSES as readonly string[]).includes(value)
	);
}

function isNextStep(value: unknown): value is DamageIntakeNextStep {
	return (
		value === "request_photo" ||
		value === "ask_which_bottles" ||
		value === "propose_replacement" ||
		value === "propose_refund" ||
		value === "escalate" ||
		value === "none"
	);
}
