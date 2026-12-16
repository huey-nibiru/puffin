import { describe, expect, it } from "vitest";
import {
	decideAgentProposal,
	DEFAULT_AGENT_TOOL,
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
		for (const category of ["missing_item", "refund_request", "other"]) {
			expect(
				decideAgentProposal({
					config: cap,
					category,
					proposedAction: "send_info_reply",
					orders: [],
					matchedOrderId: null,
				}),
			).toEqual({ propose: false, summaryNote: null });
		}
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
