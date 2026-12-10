import type { QueryParam, QueryVariable } from "./model";

export function senderExcluded(address: string, rules: string[]): boolean {
	const email = address.trim().toLowerCase();
	const at = email.lastIndexOf("@");
	if (at < 1) return false;
	const domain = email.slice(at + 1);
	for (const raw of rules) {
		const rule = raw.trim().toLowerCase();
		if (!rule) continue;
		if (rule.includes("@")) {
			if (rule === email) return true;
			continue;
		}
		const host = rule.replace(/^\*\./, "").replace(/^\./, "");
		if (!host || host.includes("@")) continue;
		if (domain === host || domain.endsWith(`.${host}`)) return true;
	}
	return false;
}

export function csatEligible(input: {
	enabled: boolean;
	sender: string;
	excludedSenders: string[];
	conversationLabelIds: string[];
	allowedLabelIds: string[];
}): boolean {
	if (!input.enabled) return false;
	if (senderExcluded(input.sender, input.excludedSenders)) return false;
	if (input.allowedLabelIds.length === 0) return true;
	return input.conversationLabelIds.some((id) => input.allowedLabelIds.includes(id));
}

export type AssignmentMember = { id: string; online: boolean };

/** Next online member after the last assignee. Nobody online means unassigned. */
export function pickRoundRobin(input: {
	members: AssignmentMember[];
	lastAssignedId: string | null;
	onlineOnly?: boolean;
}): string | null {
	const pool =
		(input.onlineOnly ?? true) ? input.members.filter((member) => member.online) : input.members;
	if (pool.length === 0) return null;
	const index = pool.findIndex((member) => member.id === input.lastAssignedId);
	return pool[(index + 1) % pool.length]?.id ?? null;
}

/**
 * A reopen while the assignee is offline moves to an online agent when
 * auto-assignment is on, and becomes unassigned otherwise.
 */
export function reassignReopened(input: {
	autoAssignment: boolean;
	reassignOffline: boolean;
	assigneeOnline: boolean;
	currentAssigneeId: string | null;
	members: AssignmentMember[];
	lastAssignedId: string | null;
}): string | null {
	if (!input.reassignOffline || input.assigneeOnline) return input.currentAssigneeId;
	if (!input.autoAssignment) return null;
	return pickRoundRobin({
		members: input.members.filter((member) => member.id !== input.currentAssigneeId),
		lastAssignedId: input.lastAssignedId,
		onlineOnly: true,
	});
}

export function mergeTarget(input: {
	enabled: boolean;
	sameMatter: boolean;
	openConversationId: string | null;
}): string | null {
	if (!input.enabled || !input.sameMatter || !input.openConversationId) return null;
	return input.openConversationId;
}

export function composeOutbound(input: {
	paused: boolean;
	bodyText: string;
	bodyHtml: string | null;
	kind: "agent" | "ai";
	agentSignature: string | null;
	aiSignature: string | null;
	agentSignaturesEnabled: boolean;
	aiSignatureEnabled: boolean;
	bcc: string | null;
}):
	| { queued: true }
	| { queued: false; bodyText: string; bodyHtml: string | null; bcc: string | null } {
	if (input.paused) return { queued: true };
	const signature =
		input.kind === "ai"
			? input.aiSignatureEnabled
				? input.aiSignature?.trim() || null
				: null
			: input.agentSignaturesEnabled
				? input.agentSignature?.trim() || null
				: null;
	if (!signature) {
		return {
			queued: false,
			bodyText: input.bodyText,
			bodyHtml: input.bodyHtml,
			bcc: input.bcc?.trim() || null,
		};
	}
	const bodyText = `${input.bodyText.replace(/\s+$/, "")}\n\n${signature}`;
	const bodyHtml = input.bodyHtml
		? `${input.bodyHtml}<p>${escapeHtml(signature).replaceAll("\n", "<br>")}</p>`
		: null;
	return { queued: false, bodyText, bodyHtml, bcc: input.bcc?.trim() || null };
}

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");
}

const VARIABLE_KEY: Record<QueryVariable, "rating" | "email" | "name" | "conversationId"> = {
	rating: "rating",
	email: "email",
	name: "name",
	conversation_id: "conversationId",
};

export function fillRedirectUrl(
	url: string,
	params: QueryParam[],
	context: { rating: string; email: string; name: string; conversationId: string },
): string {
	const target = new URL(url);
	for (const param of params) {
		const key = param.key.trim();
		if (!key) continue;
		const value = param.variable
			? context[VARIABLE_KEY[param.variable]]
			: param.value;
		target.searchParams.set(key, value);
	}
	return target.toString();
}

export function reviewDestination(
	rating: number,
	settings: {
		reviewRoutingEnabled: boolean;
		positiveRedirectUrl: string;
		positiveQueryParams: QueryParam[];
		negativeRedirectUrl: string;
		negativeQueryParams: QueryParam[];
	},
	context: { email: string; name: string; conversationId: string },
): string | null {
	if (!settings.reviewRoutingEnabled) return null;
	const shared = { ...context, rating: String(rating) };
	if (rating >= 4 && rating <= 5 && settings.positiveRedirectUrl) {
		return fillRedirectUrl(settings.positiveRedirectUrl, settings.positiveQueryParams, shared);
	}
	if (rating >= 1 && rating <= 3 && settings.negativeRedirectUrl) {
		return fillRedirectUrl(settings.negativeRedirectUrl, settings.negativeQueryParams, shared);
	}
	return null;
}

export function ratingChangeAllowed(
	submittedAt: Date,
	now: Date,
	windowMinutes: number,
): boolean {
	if (windowMinutes <= 0) return false;
	return now.getTime() - submittedAt.getTime() <= windowMinutes * 60_000;
}

/**
 * The inbox that holds the store's mailbox. The only email inbox always does.
 * An extra inbox does only when its address is the connected mailbox.
 */
export function inboxOwnsMailbox(input: {
	channelType: string;
	emailAddress: string | null;
	gmailMailbox: string | null;
	emailInboxCount: number;
}): boolean {
	if (input.channelType !== "email") return false;
	if (input.emailInboxCount <= 1) return true;
	const email = input.emailAddress?.trim().toLowerCase();
	const mailbox = input.gmailMailbox?.trim().toLowerCase();
	return Boolean(email && mailbox && email === mailbox);
}

/** Recent sign-in stands in for presence. Fifteen minutes counts as online. */
export function agentOnline(lastLoginAt: Date | null, now: Date): boolean {
	if (!lastLoginAt) return false;
	return now.getTime() - lastLoginAt.getTime() <= 15 * 60_000;
}
