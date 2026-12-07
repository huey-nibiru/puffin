/**
 * Phase 6: Self-Serve Actions Tests
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import {
	checkOrderEligibility,
	executeSelfServeAction,
} from "../self-serve";
import type { PortalSession } from "@/db/schema";

// Mock dependencies
vi.mock("@/lib/shopify/orders", () => ({
	getOrderById: vi.fn((orderId) => {
		if (orderId === "order-unshipped") {
			return Promise.resolve({
				shopifyOrderId: orderId,
				orderName: "#1234",
				email: "customer@example.com",
				displayFulfillmentStatus: "UNFULFILLED",
				cancelledAt: null,
			});
		}
		if (orderId === "order-shipped") {
			return Promise.resolve({
				shopifyOrderId: orderId,
				orderName: "#1235",
				email: "customer@example.com",
				displayFulfillmentStatus: "FULFILLED",
				cancelledAt: null,
			});
		}
		if (orderId === "order-cancelled") {
			return Promise.resolve({
				shopifyOrderId: orderId,
				orderName: "#1236",
				email: "customer@example.com",
				displayFulfillmentStatus: "UNFULFILLED",
				cancelledAt: new Date().toISOString(),
			});
		}
		return Promise.reject(new Error("Order not found"));
	}),
	findOrderIdsByNumber: vi.fn((orderNumber) => {
		if (orderNumber === "#1234") {
			return Promise.resolve(["order-123"]);
		}
		return Promise.resolve([]);
	}),
}));

vi.mock("@/lib/shopify/extended-actions", () => ({
	changeShippingAddress: vi.fn(() => Promise.resolve({ success: true })),
}));

vi.mock("@/lib/shopify/resolutions", () => ({
	cancelShopifyOrder: vi.fn(() => Promise.resolve({ success: true })),
}));

// Action permissions are now handled inline in self-serve.ts

vi.mock("@/lib/create-form-ticket", () => ({
	createFormTicket: vi.fn(() =>
		Promise.resolve({ 
			ok: true,
			ticket: { id: "ticket-123" },
			ticketNumber: "TICKET-123",
		}),
	),
}));

describe("Self-Serve Actions", () => {
	const mockSession: PortalSession = {
		id: "session-123",
		workspaceId: "workspace-123",
		customerEmail: "customer@example.com",
		orderNumber: "#1234",
		orderId: "order-unshipped",
		token: "token-123",
		expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
		usedAt: null,
		lastAccessAt: null,
		createdAt: new Date(),
	};

	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("checkOrderEligibility", () => {
		it("allows all actions for unshipped orders", async () => {
			const eligibility = await checkOrderEligibility("order-unshipped");

			expect(eligibility.eligible).toBe(true);
			expect(eligibility.canChangeAddress).toBe(true);
			expect(eligibility.canSwapProducts).toBe(true);
			expect(eligibility.canCancel).toBe(true);
		});

		it("blocks all actions for shipped orders", async () => {
			const eligibility = await checkOrderEligibility("order-shipped");

			expect(eligibility.eligible).toBe(false);
			expect(eligibility.reason).toContain("shipped");
			expect(eligibility.canChangeAddress).toBe(false);
		});

		it("blocks all actions for cancelled orders", async () => {
			const eligibility = await checkOrderEligibility("order-cancelled");

			expect(eligibility.eligible).toBe(false);
			expect(eligibility.reason).toContain("cancelled");
		});

		it("handles order not found", async () => {
			const eligibility = await checkOrderEligibility("order-invalid");

			expect(eligibility.eligible).toBe(false);
			expect(eligibility.reason).toContain("not found");
		});
	});

	describe("executeSelfServeAction", () => {
		it("rejects actions for mismatched orders", async () => {
			const result = await executeSelfServeAction(mockSession, {
				action: "cancel_order",
				orderId: "wrong-order",
				payload: {},
			});

			expect(result.success).toBe(false);
			expect(result.error).toBe("unauthorized");
		});

		it("rejects actions for ineligible orders", async () => {
			const session = { ...mockSession, orderId: "order-shipped" };

			const result = await executeSelfServeAction(session, {
				action: "cancel_order",
				orderId: "order-shipped",
				payload: {},
			});

			expect(result.success).toBe(false);
			expect(result.error).toBe("ineligible");
		});

		it("changes shipping address", async () => {
			const result = await executeSelfServeAction(mockSession, {
				action: "change_address",
				orderId: "order-unshipped",
				payload: {
					address1: "123 New St",
					city: "New City",
					province: "NY",
					zip: "10001",
					country: "US",
				},
			});

			expect(result.success).toBe(true);
			expect(result.message).toContain("updated");
		});

		it("cancels order when approval not required", async () => {
			const result = await executeSelfServeAction(mockSession, {
				action: "cancel_order",
				orderId: "order-unshipped",
				payload: { reason: "customer" },
			});

			expect(result.success).toBe(true);
			expect(result.message).toContain("cancelled");
		});

		it("cancels order directly when no approval needed", async () => {
			const result = await executeSelfServeAction(mockSession, {
				action: "cancel_order",
				orderId: "order-unshipped",
				payload: { reason: "customer" },
			});

			expect(result.success).toBe(true);
		});

		it("creates ticket for product swap", async () => {
			const result = await executeSelfServeAction(mockSession, {
				action: "swap_product",
				orderId: "order-unshipped",
				payload: {
					oldVariantId: "var-123",
					newVariantId: "var-456",
					reason: "Wrong size",
				},
			});

			expect(result.success).toBe(true);
			expect(result.requiresApproval).toBe(true);
			expect(result.ticketId).toBe("ticket-123");
		});
	});
});
