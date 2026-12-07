/**
 * Phase 6: Portal Authentication Tests
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPortalSession, verifyPortalToken } from "../auth";
import { db } from "@/db";

// Mock dependencies
vi.mock("@/db", () => ({
	db: {
		insert: vi.fn(() => ({
			values: vi.fn(() => ({
				returning: vi.fn(() => Promise.resolve([{
					id: "session-123",
					token: "token-123",
					customerEmail: "customer@example.com",
					orderNumber: "#1234",
					orderId: "order-123",
					expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
					usedAt: null,
					lastAccessAt: null,
					createdAt: new Date(),
				}])),
			})),
		})),
		select: vi.fn(() => ({
			from: vi.fn(() => ({
				where: vi.fn(() => ({
					limit: vi.fn(() => Promise.resolve([{
						id: "session-123",
						token: "token-123",
						customerEmail: "customer@example.com",
						orderNumber: "#1234",
						orderId: "order-123",
						expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
						usedAt: null,
						lastAccessAt: null,
						createdAt: new Date(),
					}])),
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

vi.mock("@/lib/shopify/orders", () => ({
	findOrderIdsByNumber: vi.fn((orderNumber) => {
		if (orderNumber === "#1234") {
			return Promise.resolve(["order-123"]);
		}
		return Promise.resolve([]);
	}),
	getOrderById: vi.fn((orderId) => {
		if (orderId === "order-123") {
			return Promise.resolve({
				shopifyOrderId: "order-123",
				orderName: "#1234",
				email: "customer@example.com",
			});
		}
		return Promise.reject(new Error("Order not found"));
	}),
}));

describe("Portal Authentication", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("createPortalSession", () => {
		it("creates a session for valid email and order", async () => {
			const result = await createPortalSession({
				email: "customer@example.com",
				orderNumber: "#1234",
			});

			expect(result.success).toBe(true);
			expect(result.sessionId).toBe("session-123");
			expect(result.token).toBe("token-123");
			expect(result.expiresAt).toBeDefined();
		});

		it("rejects when email is missing", async () => {
			const result = await createPortalSession({
				email: "",
				orderNumber: "#1234",
			});

			expect(result.success).toBe(false);
			expect(result.error).toContain("required");
		});

		it("rejects when order number is missing", async () => {
			const result = await createPortalSession({
				email: "customer@example.com",
				orderNumber: "",
			});

			expect(result.success).toBe(false);
			expect(result.error).toContain("required");
		});

		it("rejects when order is not found", async () => {
			const result = await createPortalSession({
				email: "customer@example.com",
				orderNumber: "#9999",
			});

			expect(result.success).toBe(false);
			expect(result.error).toContain("Order not found");
		});

		it("rejects when email doesn't match order", async () => {
			const result = await createPortalSession({
				email: "wrong@example.com",
				orderNumber: "#1234",
			});

			expect(result.success).toBe(false);
			expect(result.error).toContain("doesn't match");
		});
	});

	describe("verifyPortalToken", () => {
		it("verifies a valid token", async () => {
			const session = await verifyPortalToken("token-123");

			expect(session).toBeDefined();
			expect(session?.token).toBe("token-123");
			expect(session?.customerEmail).toBe("customer@example.com");
		});

		it("returns null for invalid token", async () => {
			vi.mocked(db.select).mockReturnValueOnce({
				from: vi.fn(() => ({
					where: vi.fn(() => ({
						limit: vi.fn(() => Promise.resolve([])),
					})),
				})) as any,
			} as any);

			const session = await verifyPortalToken("invalid-token");

			expect(session).toBeNull();
		});

		it("marks session as used on first access", async () => {
			await verifyPortalToken("token-123");

			expect(db.update).toHaveBeenCalled();
		});
	});
});
