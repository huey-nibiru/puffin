import { describe, it, expect, beforeEach, vi } from "vitest";
import {
	validateRefund,
	checkRefundLimits,
	type RefundValidationResult,
} from "../refund-validation";

// Mock dependencies
vi.mock("../action-permissions", () => ({
	getRefundLimits: vi.fn(async () => ({
		maxPercentage: 100,
		maxAmount: null,
		dailyMaxAmount: null,
		dailyMaxCount: null,
	})),
}));

vi.mock("@/db", () => ({
	db: {
		select: vi.fn(() => ({
			from: vi.fn(() => ({
				where: vi.fn(() => Promise.resolve([{ totalAmount: "0", count: "0" }])),
			})),
		})),
	},
}));

vi.mock("@/db/schema", () => ({
	actions: {
		type: "type",
		status: "status",
		executedAt: "executedAt",
		executionResult: "executionResult",
	},
}));

describe("refund-validation", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("validateRefund", () => {
		it("allows refunds within all limits", async () => {
			const { getRefundLimits } = await import("../action-permissions");
			vi.mocked(getRefundLimits).mockResolvedValueOnce({
				maxPercentage: 100,
				maxAmount: 1000,
				dailyMaxAmount: 10000,
				dailyMaxCount: 50,
			});

			const result = await validateRefund(100, 200);
			expect(result.allowed).toBe(true);
		});

		it("blocks refunds exceeding percentage limit", async () => {
			const { getRefundLimits } = await import("../action-permissions");
			vi.mocked(getRefundLimits).mockResolvedValueOnce({
				maxPercentage: 50,
				maxAmount: null,
				dailyMaxAmount: null,
				dailyMaxCount: null,
			});

			const result = await validateRefund(60, 100);
			expect(result.allowed).toBe(false);
			expect(result.reason).toContain("exceeds maximum allowed percentage");
			expect(result.limits?.maxPercentage).toBe(50);
		});

		it("blocks refunds exceeding amount limit", async () => {
			const { getRefundLimits } = await import("../action-permissions");
			vi.mocked(getRefundLimits).mockResolvedValueOnce({
				maxPercentage: 100,
				maxAmount: 500,
				dailyMaxAmount: null,
				dailyMaxCount: null,
			});

			const result = await validateRefund(600, 1000);
			expect(result.allowed).toBe(false);
			expect(result.reason).toContain("exceeds maximum allowed amount");
			expect(result.limits?.maxAmount).toBe(500);
		});

		it("blocks refunds exceeding daily amount limit", async () => {
			const { getRefundLimits } = await import("../action-permissions");
			vi.mocked(getRefundLimits).mockResolvedValueOnce({
				maxPercentage: 100,
				maxAmount: null,
				dailyMaxAmount: 1000,
				dailyMaxCount: null,
			});

			// Mock daily usage
			const { db } = await import("@/db");
			vi.mocked(db.select).mockReturnValueOnce({
				from: vi.fn(() => ({
					where: vi.fn(() => Promise.resolve([{ totalAmount: "900", count: "5" }])),
				})) as any,
			} as any);

			const result = await validateRefund(200, 500);
			expect(result.allowed).toBe(false);
			expect(result.reason).toContain("exceeding the daily limit");
			expect(result.limits?.dailyMaxAmount).toBe(1000);
			expect(result.limits?.dailyUsedAmount).toBe(900);
		});

		it("blocks refunds exceeding daily count limit", async () => {
			const { getRefundLimits } = await import("../action-permissions");
			vi.mocked(getRefundLimits).mockResolvedValueOnce({
				maxPercentage: 100,
				maxAmount: null,
				dailyMaxAmount: null,
				dailyMaxCount: 10,
			});

			// Mock daily usage
			const { db } = await import("@/db");
			vi.mocked(db.select).mockReturnValueOnce({
				from: vi.fn(() => ({
					where: vi.fn(() => Promise.resolve([{ totalAmount: "0", count: "10" }])),
				})) as any,
			} as any);

			const result = await validateRefund(100, 500);
			expect(result.allowed).toBe(false);
			expect(result.reason).toContain("exceeding the daily limit");
			expect(result.limits?.dailyMaxCount).toBe(10);
			expect(result.limits?.dailyUsedCount).toBe(10);
		});

		it("allows full refunds when maxPercentage is 100", async () => {
			const { getRefundLimits } = await import("../action-permissions");
			vi.mocked(getRefundLimits).mockResolvedValueOnce({
				maxPercentage: 100,
				maxAmount: null,
				dailyMaxAmount: null,
				dailyMaxCount: null,
			});

			const result = await validateRefund(100, 100);
			expect(result.allowed).toBe(true);
		});

		it("handles null order total gracefully", async () => {
			const { getRefundLimits } = await import("../action-permissions");
			vi.mocked(getRefundLimits).mockResolvedValueOnce({
				maxPercentage: 50,
				maxAmount: null,
				dailyMaxAmount: null,
				dailyMaxCount: null,
			});

			// When orderTotal is null, percentage check is skipped
			const result = await validateRefund(100, null);
			expect(result.allowed).toBe(true);
		});
	});

	describe("checkRefundLimits", () => {
		it("returns ok when refund is allowed", async () => {
			const { getRefundLimits } = await import("../action-permissions");
			vi.mocked(getRefundLimits).mockResolvedValueOnce({
				maxPercentage: 100,
				maxAmount: 1000,
				dailyMaxAmount: null,
				dailyMaxCount: null,
			});

			const result = await checkRefundLimits(100, 200);
			expect(result.ok).toBe(true);
		});

		it("returns error message when refund is blocked", async () => {
			const { getRefundLimits } = await import("../action-permissions");
			vi.mocked(getRefundLimits).mockResolvedValueOnce({
				maxPercentage: 50,
				maxAmount: null,
				dailyMaxAmount: null,
				dailyMaxCount: null,
			});

			const result = await checkRefundLimits(60, 100);
			expect(result.ok).toBe(false);
			if (!result.ok) {
				expect(result.message).toContain("exceeds maximum allowed percentage");
			}
		});
	});
});
