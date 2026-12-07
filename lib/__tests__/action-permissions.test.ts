import { describe, it, expect, beforeEach, vi } from "vitest";
import {
	getActionPermissions,
	getRefundLimits,
	getApprovalConfig,
	type ActionPermissions,
	type RefundLimits,
	type ApprovalConfig,
} from "../action-permissions";
import type { ActionType } from "@/app/ticket-queue/_shared/action-types";

// Mock integrationEnvValue
vi.mock("../integration-env", () => ({
	integrationEnvValue: vi.fn(async (key: string) => null),
}));

describe("action-permissions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		// Clear process.env
		delete process.env.ACTION_PERMISSION_ISSUE_REFUND_ENABLED;
		delete process.env.REFUND_MAX_PERCENTAGE;
		delete process.env.REFUND_MAX_AMOUNT;
		delete process.env.REFUND_DAILY_MAX_AMOUNT;
		delete process.env.REFUND_DAILY_MAX_COUNT;
		delete process.env.APPROVAL_MODE;
	});

	describe("getActionPermissions", () => {
		it("returns default permissions for issue_refund", async () => {
			const permissions = await getActionPermissions("issue_refund");
			expect(permissions).toEqual({
				enabled: true,
				requiresApproval: true,
			});
		});

		it("returns default permissions for send_info_reply", async () => {
			const permissions = await getActionPermissions("send_info_reply");
			expect(permissions).toEqual({
				enabled: true,
				requiresApproval: false,
			});
		});

		it("respects env var overrides", async () => {
			process.env.ACTION_PERMISSION_ISSUE_REFUND_ENABLED = "false";
			const permissions = await getActionPermissions("issue_refund");
			expect(permissions.enabled).toBe(false);
		});

		it("returns default permissions for new Phase 2 actions", async () => {
			const refundToCredit = await getActionPermissions("refund_to_store_credit");
			expect(refundToCredit).toEqual({
				enabled: true,
				requiresApproval: true,
			});

			const reshipOrder = await getActionPermissions("reship_order");
			expect(reshipOrder).toEqual({
				enabled: true,
				requiresApproval: true,
			});

			const changeAddress = await getActionPermissions("change_shipping_address");
			expect(changeAddress).toEqual({
				enabled: true,
				requiresApproval: true,
			});

			const holdFulfillment = await getActionPermissions("hold_fulfillment");
			expect(holdFulfillment).toEqual({
				enabled: true,
				requiresApproval: true,
			});
		});
	});

	describe("getRefundLimits", () => {
		it("returns default limits when no config is set", async () => {
			const limits = await getRefundLimits();
			expect(limits).toEqual({
				maxPercentage: 100,
				maxAmount: null,
				dailyMaxAmount: null,
				dailyMaxCount: null,
			});
		});

		it("respects env var overrides", async () => {
			process.env.REFUND_MAX_PERCENTAGE = "50";
			process.env.REFUND_MAX_AMOUNT = "500";
			process.env.REFUND_DAILY_MAX_AMOUNT = "5000";
			process.env.REFUND_DAILY_MAX_COUNT = "100";

			const limits = await getRefundLimits();
			expect(limits).toEqual({
				maxPercentage: 50,
				maxAmount: 500,
				dailyMaxAmount: 5000,
				dailyMaxCount: 100,
			});
		});

		it("ignores invalid env values", async () => {
			process.env.REFUND_MAX_PERCENTAGE = "invalid";
			process.env.REFUND_MAX_AMOUNT = "-100";

			const limits = await getRefundLimits();
			expect(limits.maxPercentage).toBe(100); // default
			expect(limits.maxAmount).toBeNull();
		});
	});

	describe("getApprovalConfig", () => {
		it("returns default config when no config is set", async () => {
			const config = await getApprovalConfig();
			expect(config).toEqual({
				mode: "approve_first",
				allowedLabels: [],
				handoverTopics: [],
				allowCustomerHandoff: true,
			});
		});

		it("respects env var overrides", async () => {
			process.env.APPROVAL_MODE = "draft_only";
			process.env.APPROVAL_ALLOWED_LABELS = "refund,damaged";
			process.env.APPROVAL_HANDOVER_TOPICS = "legal,compliance";
			process.env.APPROVAL_ALLOW_CUSTOMER_HANDOFF = "false";

			const config = await getApprovalConfig();
			expect(config).toEqual({
				mode: "draft_only",
				allowedLabels: ["refund", "damaged"],
				handoverTopics: ["legal", "compliance"],
				allowCustomerHandoff: false,
			});
		});

		it("handles empty label lists", async () => {
			process.env.APPROVAL_ALLOWED_LABELS = "";
			process.env.APPROVAL_HANDOVER_TOPICS = ",,  ,";

			const config = await getApprovalConfig();
			expect(config.allowedLabels).toEqual([]);
			expect(config.handoverTopics).toEqual([]);
		});
	});
});
