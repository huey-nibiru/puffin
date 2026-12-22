import { describe, expect, it } from "vitest";
import {
	decideAgentProposal,
	DEFAULT_AGENT_TOOL,
	formatLimitsForPrompt,
	parseAgentToolConfig,
	type AgentOrderMoney,
	type AgentToolConfig,
} from "./agent-tool";

const cap: AgentToolConfig = {
	...DEFAULT_AGENT_TOOL,
	refundCapCents: 2500,
};

function order(
	id: string,
	total: string | null,
	refundedAmount: string | null = null,
): AgentOrderMoney {
	return { shopifyOrderId: id, total, refundedAmount };
}

describe("parseAgentToolConfig", () => {
	it("fills defaults when the stored value is missing", () => {
		expect(parseAgentToolConfig(null)).toEqual(DEFAULT_AGENT_TOOL);
		expect(parseAgentToolConfig("not json")).toEqual(DEFAULT_AGENT_TOOL);
	});

	it("keeps a saved cap and ignores a partial object", () => {
		expect(parseAgentToolConfig({ enabled: false, refundCapCents: 1500 })).toEqual({
			...DEFAULT_AGENT_TOOL,
			enabled: false,
			refundCapCents: 1500,
		});
	});
});

describe("decideAgentProposal", () => {
	it("skips a draft when the tool is off", () => {
		expect(
			decideAgentProposal({
				config: { ...DEFAULT_AGENT_TOOL, enabled: false },
				category: "wismo",
				proposedAction: "send_tracking_info",
				orders: [order("1", "40.00")],
				matchedOrderId: "1",
			}),
		).toEqual({ propose: false, summaryNote: null });
	});

	it("skips categories the tool does not cover", () => {
		expect(
			decideAgentProposal({
				config: cap,
				category: "other",
				proposedAction: "send_info_reply",
				orders: [],
				matchedOrderId: null,
			}),
		).toEqual({ propose: false, summaryNote: null });
	});

	it("covers missing item and refund request when those switches are on", () => {
		expect(
			decideAgentProposal({
				config: cap,
				category: "missing_item",
				proposedAction: "send_info_reply",
				orders: [],
				matchedOrderId: null,
			}),
		).toEqual({ propose: true, summaryNote: null });
	});

	it("skips a type whose switch is off", () => {
		expect(
			decideAgentProposal({
				config: { ...cap, damagedItem: false },
				category: "damaged_item",
				proposedAction: "issue_replacement",
				orders: [order("1", "40.00")],
				matchedOrderId: "1",
			}),
		).toEqual({ propose: false, summaryNote: null });
	});

	it("proposes a non-refund action for an enabled type", () => {
		expect(
			decideAgentProposal({
				config: cap,
				category: "general_inquiry",
				proposedAction: "send_info_reply",
				orders: [],
				matchedOrderId: null,
			}),
		).toEqual({ propose: true, summaryNote: null });
	});

	it("does not propose a refund until a cap is set", () => {
		expect(
			decideAgentProposal({
				config: DEFAULT_AGENT_TOOL,
				category: "wismo",
				proposedAction: "issue_refund",
				orders: [order("1", "20.00")],
				matchedOrderId: "1",
			}).summaryNote,
		).toBe("Refund not proposed: no refund cap is set.");
	});

	it("does not propose a refund without a matched order total", () => {
		expect(
			decideAgentProposal({
				config: cap,
				category: "wismo",
				proposedAction: "issue_refund",
				orders: [order("1", null)],
				matchedOrderId: "1",
			}).summaryNote,
		).toMatch(/no total/);
	});

	it("drops a refund over the cap and keeps one at the cap", () => {
		const over = decideAgentProposal({
			config: cap,
			category: "wismo",
			proposedAction: "issue_refund",
			orders: [order("1", "25.01")],
			matchedOrderId: "1",
		});
		expect(over.propose).toBe(false);
		expect(over.summaryNote).toBe(
			"Refund not proposed: the order total is over the $25.00 cap.",
		);

		expect(
			decideAgentProposal({
				config: cap,
				category: "damaged_item",
				proposedAction: "issue_refund",
				orders: [order("1", "25.00")],
				matchedOrderId: "1",
			}),
		).toEqual({ propose: true, summaryNote: null });
	});

	it("drops a refund when recent orders are at least 40% refunded", () => {
		const decision = decideAgentProposal({
			config: cap,
			category: "general_inquiry",
			proposedAction: "issue_refund",
			orders: [
				order("1", "20.00", "0.00"),
				order("2", "30.00", "20.00"),
			],
			matchedOrderId: "1",
		});
		expect(decision.propose).toBe(false);
		expect(decision.summaryNote).toMatch(/40%/);
	});

	it("drops a refund when the only order was already refunded", () => {
		const decision = decideAgentProposal({
			config: cap,
			category: "wismo",
			proposedAction: "issue_refund",
			orders: [order("1", "20.00", "1.00")],
			matchedOrderId: "1",
		});
		expect(decision.propose).toBe(false);
		expect(decision.summaryNote).toMatch(/only order was already refunded/);
	});

	it("blocks a refund over the percent cap", () => {
		const decision = decideAgentProposal({
			config: { ...cap, refundCapCents: 10000, refundMaxPercent: 50 },
			category: "refund_request",
			proposedAction: "issue_refund",
			orders: [order("1", "40.00")],
			matchedOrderId: "1",
			guardrails: { refundAmountCents: 3000 },
		});
		expect(decision.propose).toBe(false);
		expect(decision.summaryNote).toMatch(/50%/);
	});

	it("blocks a replacement over the value cap", () => {
		const decision = decideAgentProposal({
			config: { ...cap, replacementCapCents: 2000 },
			category: "damaged_item",
			proposedAction: "issue_replacement",
			orders: [order("1", "40.00")],
			matchedOrderId: "1",
			guardrails: { replacementValueCents: 2500, hasShippingAddress: true },
		});
		expect(decision.propose).toBe(false);
		expect(decision.summaryNote).toMatch(/replacement value/);
	});

	it("blocks a second replacement unless a person overrides", () => {
		const blocked = decideAgentProposal({
			config: cap,
			category: "damaged_item",
			proposedAction: "issue_replacement",
			orders: [order("1", "40.00")],
			matchedOrderId: "1",
			guardrails: { priorReplacementCount: 1, hasShippingAddress: true },
		});
		expect(blocked.propose).toBe(false);
		expect(
			decideAgentProposal({
				config: cap,
				category: "damaged_item",
				proposedAction: "issue_replacement",
				orders: [order("1", "40.00")],
				matchedOrderId: "1",
				guardrails: {
					priorReplacementCount: 1,
					hasShippingAddress: true,
					humanOverride: true,
				},
			}).propose,
		).toBe(true);
	});

	it("blocks a shop change without a matched order", () => {
		const decision = decideAgentProposal({
			config: cap,
			category: "damaged_item",
			proposedAction: "issue_replacement",
			orders: [],
			matchedOrderId: null,
		});
		expect(decision.propose).toBe(false);
		expect(decision.summaryNote).toMatch(/matched order/);
	});

	it("blocks refund or replacement while damage intake is incomplete", () => {
		const decision = decideAgentProposal({
			config: cap,
			category: "damaged_item",
			proposedAction: "issue_replacement",
			orders: [order("1", "20.00")],
			matchedOrderId: "1",
			guardrails: { damageIntakeIncomplete: true },
		});
		expect(decision.propose).toBe(false);
		expect(decision.summaryNote).toMatch(/damage intake/);
	});

	it("rechecks limits at confirm time", () => {
		const decision = decideAgentProposal({
			config: { ...cap, enabled: false },
			category: "wismo",
			proposedAction: "issue_refund",
			orders: [order("1", "20.00")],
			matchedOrderId: "1",
			guardrails: { confirmTime: true, refundAmountCents: 3000 },
		});
		expect(decision.propose).toBe(false);
		expect(decision.summaryNote).toMatch(/over the \$25.00 cap/);
	});

	it("blocks a refund inside the 30-day customer cooldown", () => {
		const decision = decideAgentProposal({
			config: cap,
			category: "refund_request",
			proposedAction: "issue_refund",
			orders: [order("1", "20.00"), order("2", "30.00")],
			matchedOrderId: "1",
			guardrails: { customerRefundedWithinDays: 10 },
		});
		expect(decision.propose).toBe(false);
		expect(decision.summaryNote).toMatch(/30 days/);
	});

	it("tells the classifier when refunds are off and replacements have a cap", () => {
		const text = formatLimitsForPrompt({
			...DEFAULT_AGENT_TOOL,
			replacementCapCents: 4000,
		});
		expect(text).toMatch(/do not propose a refund/);
		expect(text).toMatch(/\$40.00/);
	});

	it("proposes a refund under the cap when history is clean", () => {
		expect(
			decideAgentProposal({
				config: cap,
				category: "wismo",
				proposedAction: "issue_refund",
				orders: [
					order("1", "20.00", "0.00"),
					order("2", "80.00", "10.00"),
				],
				matchedOrderId: "1",
			}),
		).toEqual({ propose: true, summaryNote: null });
	});
});
