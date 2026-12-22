export const AGENT_ACTION_TYPES = [
	"issue_refund",
	"issue_replacement",
	"cancel_order",
	"manage_subscription",
	"send_tracking_info",
	"send_info_reply",
	"escalate_to_human",
] as const;

export type AgentActionType = (typeof AGENT_ACTION_TYPES)[number];

export type AgentActionToggles = Record<AgentActionType, boolean>;

export type AgentToolConfig = {
	enabled: boolean;
	wismo: boolean;
	generalInquiry: boolean;
	damagedItem: boolean;
	missingItem: boolean;
	refundRequest: boolean;
	refundCapCents: number | null;
	refundMaxPercent: number | null;
	dailyRefundCapCents: number | null;
	dailyRefundCount: number | null;
	replacementCapCents: number | null;
	dailyReplacementCount: number | null;
	dailyReplacementCapCents: number | null;
	requireApproval: boolean;
	actions: AgentActionToggles;
	askHumanBefore: AgentActionToggles;
};

export const DEFAULT_ACTION_TOGGLES: AgentActionToggles = {
	issue_refund: true,
	issue_replacement: true,
	cancel_order: true,
	manage_subscription: true,
	send_tracking_info: true,
	send_info_reply: true,
	escalate_to_human: true,
};

export const DEFAULT_ASK_HUMAN: AgentActionToggles = {
	issue_refund: true,
	issue_replacement: true,
	cancel_order: true,
	manage_subscription: true,
	send_tracking_info: false,
	send_info_reply: false,
	escalate_to_human: false,
};

export const DEFAULT_AGENT_TOOL: AgentToolConfig = {
	enabled: true,
	wismo: true,
	generalInquiry: true,
	damagedItem: true,
	missingItem: true,
	refundRequest: true,
	refundCapCents: null,
	refundMaxPercent: null,
	dailyRefundCapCents: null,
	dailyRefundCount: null,
	replacementCapCents: null,
	dailyReplacementCount: null,
	dailyReplacementCapCents: null,
	requireApproval: true,
	actions: { ...DEFAULT_ACTION_TOGGLES },
	askHumanBefore: { ...DEFAULT_ASK_HUMAN },
};

export type AgentOrderMoney = {
	shopifyOrderId: string;
	total: string | null;
	refundedAmount: string | null;
};

export type AgentProposalDecision = {
	propose: boolean;
	summaryNote: string | null;
};

export type AgentGuardrailContext = {
	refundAmountCents?: number | null;
	replacementValueCents?: number | null;
	writerOwnsOrder?: boolean;
	damageIntakeIncomplete?: boolean;
	safetyEscalate?: boolean;
	dailyRefundCents?: number;
	dailyRefundCount?: number;
	dailyReplacementCount?: number;
	dailyReplacementCents?: number;
	priorRefundOnOrder?: boolean;
	customerRefundedWithinDays?: number | null;
	priorReplacementCount?: number;
	humanOverride?: boolean;
	hasRefundableUnits?: boolean;
	hasShippingAddress?: boolean;
	orderUnfulfilled?: boolean;
	confirmTime?: boolean;
};

const TYPE_FLAGS = {
	wismo: "wismo",
	general_inquiry: "generalInquiry",
	damaged_item: "damagedItem",
	missing_item: "missingItem",
	refund_request: "refundRequest",
} as const;

type PermittedCategory = keyof typeof TYPE_FLAGS;

const SHOP_ACTIONS = new Set([
	"issue_refund",
	"issue_replacement",
	"cancel_order",
	"manage_subscription",
]);

export function parseAgentToolConfig(value: unknown): AgentToolConfig {
	let parsed = value;
	if (typeof parsed === "string") {
		try {
			parsed = JSON.parse(parsed);
		} catch {
			return cloneDefaultConfig();
		}
	}
	if (!parsed || typeof parsed !== "object") return cloneDefaultConfig();
	const row = parsed as Record<string, unknown>;
	return {
		enabled: booleanOr(row.enabled, DEFAULT_AGENT_TOOL.enabled),
		wismo: booleanOr(row.wismo, DEFAULT_AGENT_TOOL.wismo),
		generalInquiry: booleanOr(
			row.generalInquiry,
			DEFAULT_AGENT_TOOL.generalInquiry,
		),
		damagedItem: booleanOr(row.damagedItem, DEFAULT_AGENT_TOOL.damagedItem),
		missingItem: booleanOr(row.missingItem, DEFAULT_AGENT_TOOL.missingItem),
		refundRequest: booleanOr(
			row.refundRequest,
			DEFAULT_AGENT_TOOL.refundRequest,
		),
		refundCapCents: capCentsOrNull(row.refundCapCents),
		refundMaxPercent: percentOrNull(row.refundMaxPercent),
		dailyRefundCapCents: capCentsOrNull(row.dailyRefundCapCents),
		dailyRefundCount: countOrNull(row.dailyRefundCount),
		replacementCapCents: capCentsOrNull(row.replacementCapCents),
		dailyReplacementCount: countOrNull(row.dailyReplacementCount),
		dailyReplacementCapCents: capCentsOrNull(row.dailyReplacementCapCents),
		requireApproval: true,
		actions: parseActionToggles(row.actions, DEFAULT_ACTION_TOGGLES),
		askHumanBefore: parseActionToggles(row.askHumanBefore, DEFAULT_ASK_HUMAN),
	};
}

export function refundCapInputValue(cents: number | null): string {
	if (cents == null) return "";
	return (cents / 100).toFixed(2);
}

export function percentInputValue(value: number | null): string {
	if (value == null) return "";
	return String(value);
}

export function countInputValue(value: number | null): string {
	if (value == null) return "";
	return String(value);
}

export function formatLimitsForPrompt(config: AgentToolConfig): string {
	const lines = [
		config.refundCapCents == null
			? "Refunds: no cap is set, so do not propose a refund."
			: `Refunds: max ${formatDollars(config.refundCapCents)} per refund.`,
		config.refundMaxPercent == null
			? "Refunds: no percent-of-order cap."
			: `Refunds: max ${config.refundMaxPercent}% of the order total.`,
		config.dailyRefundCapCents == null
			? "Refunds: no daily dollar cap."
			: `Refunds: daily dollar cap ${formatDollars(config.dailyRefundCapCents)}.`,
		config.dailyRefundCount == null
			? "Refunds: no daily count cap."
			: `Refunds: daily count cap ${config.dailyRefundCount}.`,
		"Refunds: one proposal per order unless a person overrides. 30-day customer cooldown unless a person overrides.",
		config.replacementCapCents == null
			? "Replacements: no per-ticket value cap."
			: `Replacements: max retail value ${formatDollars(config.replacementCapCents)} per ticket.`,
		config.dailyReplacementCount == null
			? "Replacements: no daily count cap."
			: `Replacements: daily count cap ${config.dailyReplacementCount}.`,
		config.dailyReplacementCapCents == null
			? "Replacements: no daily value cap."
			: `Replacements: daily value cap ${formatDollars(config.dailyReplacementCapCents)}.`,
		"Replacements: a second or third replacement for the same customer needs a person.",
		"Shop changes need a matched order the writer owns. Incomplete damage intake is an info reply only.",
		"Safety, allergen, illness, chargeback, legal, wholesale, and press cases escalate.",
		"A person confirms every shop change and every send. Do not promise an action these limits would drop.",
	];
	const disabled = AGENT_ACTION_TYPES.filter(
		(action) => config.actions[action] === false,
	);
	if (disabled.length) {
		lines.push(`Disabled actions: ${disabled.join(", ")}.`);
	}
	return lines.join("\n");
}

/** Whether the agent may save a draft and a pending action for this classification. */
export function decideAgentProposal(input: {
	config: AgentToolConfig;
	category: string | null;
	proposedAction: string | null;
	orders: AgentOrderMoney[];
	matchedOrderId: string | null;
	guardrails?: AgentGuardrailContext;
}): AgentProposalDecision {
	const rails = input.guardrails ?? {};
	const confirmTime = rails.confirmTime === true;

	if (!confirmTime) {
		if (!input.config.enabled || !typeIsEnabled(input.config, input.category)) {
			return { propose: false, summaryNote: null };
		}
	}
	if (!input.proposedAction) {
		return { propose: false, summaryNote: null };
	}

	if (rails.safetyEscalate && SHOP_ACTIONS.has(input.proposedAction)) {
		return blocked(
			"Shop change not proposed: safety, allergen, legal, wholesale, or press needs a person.",
		);
	}

	if (
		isAgentActionType(input.proposedAction) &&
		input.config.actions[input.proposedAction] === false
	) {
		return blocked(
			`${actionLabel(input.proposedAction)} not proposed: that action is turned off.`,
		);
	}

	if (
		rails.damageIntakeIncomplete &&
		(input.proposedAction === "issue_refund" ||
			input.proposedAction === "issue_replacement")
	) {
		return blocked(
			"Replacement or refund not proposed: damage intake is still waiting on a photo or which bottles broke.",
		);
	}

	if (SHOP_ACTIONS.has(input.proposedAction)) {
		if (!input.matchedOrderId) {
			return blocked(
				"Shop change not proposed: no matched order the writer owns.",
			);
		}
		if (rails.writerOwnsOrder === false) {
			return blocked(
				"Shop change not proposed: the writer does not own the matched order.",
			);
		}
	}

	if (input.proposedAction === "issue_refund") {
		return decideRefund(input, rails);
	}

	if (input.proposedAction === "issue_replacement") {
		return decideReplacement(input, rails);
	}

	if (input.proposedAction === "cancel_order") {
		if (rails.orderUnfulfilled === false) {
			return blocked(
				"Cancel not proposed: the matched order is already fulfilled.",
			);
		}
	}

	return { propose: true, summaryNote: null };
}

export function decideConfirmGuardrails(input: {
	config: AgentToolConfig;
	category: string | null;
	proposedAction: string | null;
	orders: AgentOrderMoney[];
	matchedOrderId: string | null;
	guardrails?: AgentGuardrailContext;
}): AgentProposalDecision {
	return decideAgentProposal({
		...input,
		guardrails: { ...input.guardrails, confirmTime: true },
	});
}

function decideRefund(
	input: {
		config: AgentToolConfig;
		orders: AgentOrderMoney[];
		matchedOrderId: string | null;
	},
	rails: AgentGuardrailContext,
): AgentProposalDecision {
	if (input.config.refundCapCents == null) {
		return blocked("Refund not proposed: no refund cap is set.");
	}

	const matched = input.orders.find(
		(order) => order.shopifyOrderId === input.matchedOrderId,
	);
	const totalCents = matched ? dollarsToCents(matched.total) : null;
	if (totalCents == null) {
		return blocked(
			"Refund not proposed: the matched order has no total to check against the cap.",
		);
	}

	const amountCents = rails.refundAmountCents ?? totalCents;
	if (rails.refundAmountCents == null && totalCents > input.config.refundCapCents) {
		return blocked(
			`Refund not proposed: the order total is over the ${formatDollars(input.config.refundCapCents)} cap.`,
		);
	}
	if (amountCents > input.config.refundCapCents) {
		return blocked(
			`Refund not proposed: the refund is over the ${formatDollars(input.config.refundCapCents)} cap.`,
		);
	}

	if (
		input.config.refundMaxPercent != null &&
		totalCents > 0 &&
		(amountCents / totalCents) * 100 > input.config.refundMaxPercent
	) {
		return blocked(
			`Refund not proposed: the refund is over the ${input.config.refundMaxPercent}% order cap.`,
		);
	}

	if (rails.hasRefundableUnits === false) {
		return blocked("Refund not proposed: no refundable units are selected.");
	}

	if (rails.priorRefundOnOrder && !rails.humanOverride) {
		return blocked(
			"Refund not proposed: this order already has a refund. A person can override.",
		);
	}

	if (
		rails.customerRefundedWithinDays != null &&
		rails.customerRefundedWithinDays < 30 &&
		!rails.humanOverride
	) {
		return blocked(
			"Refund not proposed: this customer was refunded in the last 30 days. A person can override.",
		);
	}

	if (
		input.config.dailyRefundCount != null &&
		(rails.dailyRefundCount ?? 0) >= input.config.dailyRefundCount
	) {
		return blocked(
			`Refund not proposed: the daily refund count of ${input.config.dailyRefundCount} is already used.`,
		);
	}

	if (
		input.config.dailyRefundCapCents != null &&
		(rails.dailyRefundCents ?? 0) + amountCents >
			input.config.dailyRefundCapCents
	) {
		return blocked(
			`Refund not proposed: the daily refund dollar cap of ${formatDollars(input.config.dailyRefundCapCents)} would be exceeded.`,
		);
	}

	const historyNote = refundHistoryNote(input.orders);
	if (historyNote) return { propose: false, summaryNote: historyNote };
	return { propose: true, summaryNote: null };
}

function decideReplacement(
	input: {
		config: AgentToolConfig;
		matchedOrderId: string | null;
	},
	rails: AgentGuardrailContext,
): AgentProposalDecision {
	if (rails.hasShippingAddress === false) {
		return blocked(
			"Replacement not proposed: the matched order has no shipping address.",
		);
	}
	if (rails.hasRefundableUnits === false) {
		return blocked(
			"Replacement not proposed: choose units on the ticket first.",
		);
	}

	const valueCents = rails.replacementValueCents ?? 0;
	if (
		input.config.replacementCapCents != null &&
		valueCents > input.config.replacementCapCents
	) {
		return blocked(
			`Replacement not proposed: the replacement value is over the ${formatDollars(input.config.replacementCapCents)} cap.`,
		);
	}

	if (
		input.config.dailyReplacementCount != null &&
		(rails.dailyReplacementCount ?? 0) >= input.config.dailyReplacementCount
	) {
		return blocked(
			`Replacement not proposed: the daily replacement count of ${input.config.dailyReplacementCount} is already used.`,
		);
	}

	if (
		input.config.dailyReplacementCapCents != null &&
		(rails.dailyReplacementCents ?? 0) + valueCents >
			input.config.dailyReplacementCapCents
	) {
		return blocked(
			`Replacement not proposed: the daily replacement value cap of ${formatDollars(input.config.dailyReplacementCapCents)} would be exceeded.`,
		);
	}

	if ((rails.priorReplacementCount ?? 0) >= 1 && !rails.humanOverride) {
		return blocked(
			"Replacement not proposed: this customer already received a replacement. Escalate or override.",
		);
	}

	return { propose: true, summaryNote: null };
}

function typeIsEnabled(
	config: AgentToolConfig,
	category: string | null,
): boolean {
	if (!category || !(category in TYPE_FLAGS)) return false;
	const flag = TYPE_FLAGS[category as PermittedCategory];
	return config[flag];
}

function refundHistoryNote(orders: AgentOrderMoney[]): string | null {
	if (orders.length === 1) {
		const refunded = dollarsToCents(orders[0]?.refundedAmount) ?? 0;
		if (refunded > 0) {
			return "Refund not proposed: the customer's only order was already refunded.";
		}
	}

	let spend = 0;
	let refunded = 0;
	for (const order of orders) {
		const total = dollarsToCents(order.total);
		if (total != null && total > 0) spend += total;
		refunded += dollarsToCents(order.refundedAmount) ?? 0;
	}
	if ((spend > 0 && refunded / spend >= 0.4) || (spend <= 0 && refunded > 0)) {
		return "Refund not proposed: refunded dollars are at least 40% of recent order totals.";
	}
	return null;
}

function blocked(summaryNote: string): AgentProposalDecision {
	return { propose: false, summaryNote };
}

function isAgentActionType(value: string): value is AgentActionType {
	return (AGENT_ACTION_TYPES as readonly string[]).includes(value);
}

function actionLabel(action: AgentActionType): string {
	switch (action) {
		case "issue_refund":
			return "Refund";
		case "issue_replacement":
			return "Replacement";
		case "cancel_order":
			return "Cancel";
		case "manage_subscription":
			return "Subscription change";
		case "send_tracking_info":
			return "Tracking reply";
		case "send_info_reply":
			return "Info reply";
		case "escalate_to_human":
			return "Escalation";
	}
}

function parseActionToggles(
	value: unknown,
	fallback: AgentActionToggles,
): AgentActionToggles {
	const next = { ...fallback };
	if (!value || typeof value !== "object" || Array.isArray(value)) return next;
	const row = value as Record<string, unknown>;
	for (const key of AGENT_ACTION_TYPES) {
		if (typeof row[key] === "boolean") next[key] = row[key];
	}
	return next;
}

function cloneDefaultConfig(): AgentToolConfig {
	return {
		...DEFAULT_AGENT_TOOL,
		actions: { ...DEFAULT_ACTION_TOGGLES },
		askHumanBefore: { ...DEFAULT_ASK_HUMAN },
	};
}

function dollarsToCents(value: string | null | undefined): number | null {
	if (value == null || value.trim() === "") return null;
	const amount = Number(value);
	if (!Number.isFinite(amount)) return null;
	return Math.round(amount * 100);
}

function formatDollars(cents: number): string {
	return `$${(cents / 100).toFixed(2)}`;
}

function booleanOr(value: unknown, fallback: boolean): boolean {
	return typeof value === "boolean" ? value : fallback;
}

function capCentsOrNull(value: unknown): number | null {
	if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
		return null;
	}
	return value;
}

function percentOrNull(value: unknown): number | null {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
		return null;
	}
	return Math.min(100, value);
}

function countOrNull(value: unknown): number | null {
	if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
		return null;
	}
	return value;
}
