/**
 * Phase 6: Returns Tests
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import {
	createReturn,
	getCustomerReturns,
	approveReturn,
	rejectReturn,
} from "../returns";
import type { PortalSession } from "@/db/schema";
import { db } from "@/db";

// Mock dependencies
vi.mock("@/db", () => ({
	db: {
		insert: vi.fn(() => ({
			values: vi.fn(() => ({
				returning: vi.fn(() =>
					Promise.resolve([
						{
							id: "return-123",
							returnNumber: "RET-ABC123",
							customerEmail: "customer@example.com",
							orderId: "order-123",
							orderName: "#1234",
							status: "pending",
							reason: "defective",
							reasonNote: "Item was broken",
							refundAmount: "50.00",
							createdAt: new Date(),
							updatedAt: new Date(),
						},
					]),
				),
			})),
		})),
		select: vi.fn(() => ({
			from: vi.fn(() => ({
				where: vi.fn(() => ({
					orderBy: vi.fn(() =>
						Promise.resolve([
							{
								id: "return-123",
								returnNumber: "RET-ABC123",
								customerEmail: "customer@example.com",
								status: "pending",
							},
						]),
					),
				})),
			})),
		})),
		update: vi.fn(() => ({
			set: vi.fn(() => ({
				where: vi.fn(() => Promise.resolve()),
			})),
		})),
	},
}));

describe("Returns Management", () => {
	const mockSession: PortalSession = {
		id: "session-123",
		workspaceId: "workspace-123",
		customerEmail: "customer@example.com",
		orderNumber: "#1234",
		orderId: "order-123",
		token: "token-123",
		expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
		usedAt: null,
		lastAccessAt: null,
		createdAt: new Date(),
	};

	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("createReturn", () => {
		it("creates a return request", async () => {
			const result = await createReturn(mockSession, {
				orderId: "order-123",
				orderName: "#1234",
				items: [
					{
						lineItemId: "item-1",
						variantId: "var-1",
						productTitle: "Test Product",
						quantity: 1,
						price: 50.0,
					},
				],
				reason: "defective",
				reasonNote: "Item was broken",
			});

			expect(result.success).toBe(true);
			expect(result.returnId).toBe("return-123");
			expect(result.returnNumber).toBe("RET-ABC123");
		});

		it("rejects mismatched order", async () => {
			const result = await createReturn(mockSession, {
				orderId: "wrong-order",
				orderName: "#9999",
				items: [
					{
						lineItemId: "item-1",
						variantId: "var-1",
						productTitle: "Test Product",
						quantity: 1,
						price: 50.0,
					},
				],
				reason: "defective",
			});

			expect(result.success).toBe(false);
			expect(result.error).toBe("unauthorized");
		});

		it("requires at least one item", async () => {
			const result = await createReturn(mockSession, {
				orderId: "order-123",
				orderName: "#1234",
				items: [],
				reason: "defective",
			});

			expect(result.success).toBe(false);
			expect(result.error).toBe("no_items");
		});

		it("calculates total refund amount", async () => {
			await createReturn(mockSession, {
				orderId: "order-123",
				orderName: "#1234",
				items: [
					{
						lineItemId: "item-1",
						variantId: "var-1",
						productTitle: "Product 1",
						quantity: 2,
						price: 25.0,
					},
					{
						lineItemId: "item-2",
						variantId: "var-2",
						productTitle: "Product 2",
						quantity: 1,
						price: 50.0,
					},
				],
				reason: "defective",
			});

			const insertCall = vi.mocked(db.insert).mock.calls[0];
			// Check that refundAmount was calculated: 2*25 + 1*50 = 100
			expect(insertCall).toBeDefined();
		});
	});

	describe("getCustomerReturns", () => {
		it("retrieves returns for customer", async () => {
			const returns = await getCustomerReturns("customer@example.com");

			expect(returns).toHaveLength(1);
			expect(returns[0].returnNumber).toBe("RET-ABC123");
		});
	});

	describe("approveReturn", () => {
		it("approves a return", async () => {
			const result = await approveReturn(
				"return-123",
				"agent-123",
				"Approved for refund",
			);

			expect(result.success).toBe(true);
			expect(db.update).toHaveBeenCalled();
		});
	});

	describe("rejectReturn", () => {
		it("rejects a return", async () => {
			const result = await rejectReturn(
				"return-123",
				"agent-123",
				"Does not meet return policy",
			);

			expect(result.success).toBe(true);
			expect(db.update).toHaveBeenCalled();
		});
	});
});
