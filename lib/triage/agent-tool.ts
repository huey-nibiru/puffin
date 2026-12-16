export type AgentToolConfig = {
	enabled: boolean;
	wismo: boolean;
	generalInquiry: boolean;
	damagedItem: boolean;
	refundCapCents: number | null;
};

export const DEFAULT_AGENT_TOOL: AgentToolConfig = {
	enabled: true,
	wismo: true,
	generalInquiry: true,
	damagedItem: true,
	refundCapCents: null,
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

const TYPE_FLAGS = {
	wismo: "wismo",
	general_inquiry: "generalInquiry",
	damaged_item: "damagedItem",
} as const;

type PermittedCategory = keyof typeof TYPE_FLAGS;

export function parseAgentToolConfig(value: unknown): AgentToolConfig {
	let parsed = value;
	if (typeof parsed === "string") {
		try {
			parsed = JSON.parse(parsed);
		} catch {
			return { ...DEFAULT_AGENT_TOOL };
		}
	}
	if (!parsed || typeof parsed !== "object") return { ...DEFAULT_AGENT_TOOL };
	const row = parsed as Record<string, unknown>;
	return {
		enabled: booleanOr(row.enabled, DEFAULT_AGENT_TOOL.enabled),
		wismo: booleanOr(row.wismo, DEFAULT_AGENT_TOOL.wismo),
		generalInquiry: booleanOr(
			row.generalInquiry,
			DEFAULT_AGENT_TOOL.generalInquiry,
		),
		damagedItem: booleanOr(row.damagedItem, DEFAULT_AGENT_TOOL.damagedItem),
		refundCapCents: capCentsOrNull(row.refundCapCents),
	};
}

export function refundCapInputValue(cents: number | null): string {
	if (cents == null) return "";
	return (cents / 100).toFixed(2);
}

/** Whether the agent may save a draft and a pending action for this classification. */
export function decideAgentProposal(input: {
	config: AgentToolConfig;
	category: string | null;
	proposedAction: string | null;
	orders: AgentOrderMoney[];
	matchedOrderId: string | null;
}): AgentProposalDecision {
	if (!input.config.enabled || !typeIsEnabled(input.config, input.category)) {
		return { propose: false, summaryNote: null };
	}
	if (!input.proposedAction) {
		return { propose: false, summaryNote: null };
	}
	if (input.proposedAction !== "issue_refund") {
		return { propose: true, summaryNote: null };
	}

	if (input.config.refundCapCents == null) {
		return {
			propose: false,
			summaryNote: "Refund not proposed: no refund cap is set.",
		};
	}

	const matched = input.orders.find(
		(order) => order.shopifyOrderId === input.matchedOrderId,
	);
	const totalCents = matched ? dollarsToCents(matched.total) : null;
	if (totalCents == null) {
		return {
			propose: false,
			summaryNote:
				"Refund not proposed: the matched order has no total to check against the cap.",
		};
	}
	if (totalCents > input.config.refundCapCents) {
		return {
			propose: false,
			summaryNote: `Refund not proposed: the order total is over the ${formatDollars(input.config.refundCapCents)} cap.`,
		};
	}

	const historyNote = refundHistoryNote(input.orders);
	if (historyNote) return { propose: false, summaryNote: historyNote };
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
