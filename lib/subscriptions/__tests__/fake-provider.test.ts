/**
 * Phase 5: Fake provider tests
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
	FakeSubscriptionProvider,
	createFakeSubscription,
	clearFakeSubscriptions,
	getAllFakeSubscriptions,
} from "../fake-provider";

describe("FakeSubscriptionProvider", () => {
	const provider = new FakeSubscriptionProvider("recharge");

	beforeEach(() => {
		clearFakeSubscriptions();
	});

	it("should be always configured", async () => {
		expect(await provider.isConfigured()).toBe(true);
	});

	it("should find subscriptions by email", async () => {
		createFakeSubscription("customer@example.com");
		createFakeSubscription("customer@example.com");
		createFakeSubscription("other@example.com");

		const subs = await provider.findByEmail("customer@example.com");
		expect(subs).toHaveLength(2);
		expect(subs[0].customerId).toBeTruthy();
	});

	it("should return empty array for unknown email", async () => {
		const subs = await provider.findByEmail("unknown@example.com");
		expect(subs).toHaveLength(0);
	});

	it("should get subscription by ID", async () => {
		const created = createFakeSubscription("customer@example.com");
		const fetched = await provider.getSubscription(created.id);

		expect(fetched).toBeTruthy();
		expect(fetched?.id).toBe(created.id);
		expect(fetched?.productTitle).toBe(created.productTitle);
	});

	it("should return null for unknown subscription ID", async () => {
		const fetched = await provider.getSubscription("sub_unknown");
		expect(fetched).toBeNull();
	});

	it("should support all actions", () => {
		expect(provider.supportsAction("cancel")).toBe(true);
		expect(provider.supportsAction("pause")).toBe(true);
		expect(provider.supportsAction("resume")).toBe(true);
		expect(provider.supportsAction("skip_next")).toBe(true);
		expect(provider.supportsAction("delay_next")).toBe(true);
		expect(provider.supportsAction("swap_items")).toBe(true);
		expect(provider.supportsAction("apply_discount")).toBe(true);
	});

	describe("cancel", () => {
		it("should cancel an active subscription", async () => {
			const sub = createFakeSubscription("customer@example.com");

			const result = await provider.cancel({
				subscriptionId: sub.id,
				reason: "Customer requested",
			});

			expect(result.success).toBe(true);
			expect(result.subscription.status).toBe("cancelled");
			expect(result.subscription.cancelledAt).toBeTruthy();
			expect(result.message).toContain("Cancelled");
		});

		it("should handle already cancelled subscription", async () => {
			const sub = createFakeSubscription("customer@example.com", {
				status: "cancelled",
				cancelledAt: new Date().toISOString(),
			});

			const result = await provider.cancel({
				subscriptionId: sub.id,
			});

			expect(result.success).toBe(true);
			expect(result.alreadyInState).toBe(true);
			expect(result.message).toContain("already cancelled");
		});
	});

	describe("pause", () => {
		it("should pause an active subscription", async () => {
			const sub = createFakeSubscription("customer@example.com");

			const result = await provider.pause({
				subscriptionId: sub.id,
				months: 2,
			});

			expect(result.success).toBe(true);
			expect(result.subscription.status).toBe("paused");
			expect(result.subscription.nextChargeAt).toBeTruthy();
			expect(result.message).toContain("Paused");
		});

		it("should not pause a cancelled subscription", async () => {
			const sub = createFakeSubscription("customer@example.com", {
				status: "cancelled",
			});

			await expect(
				provider.pause({
					subscriptionId: sub.id,
					months: 1,
				}),
			).rejects.toThrow("can't be paused");
		});
	});

	describe("resume", () => {
		it("should resume a cancelled subscription", async () => {
			const sub = createFakeSubscription("customer@example.com", {
				status: "cancelled",
			});

			const result = await provider.resume({
				subscriptionId: sub.id,
			});

			expect(result.success).toBe(true);
			expect(result.subscription.status).toBe("active");
			expect(result.message).toContain("Resumed");
		});

		it("should handle already active subscription", async () => {
			const sub = createFakeSubscription("customer@example.com");

			const result = await provider.resume({
				subscriptionId: sub.id,
			});

			expect(result.success).toBe(true);
			expect(result.alreadyInState).toBe(true);
			expect(result.message).toContain("already active");
		});
	});

	describe("skipNext", () => {
		it("should skip next order", async () => {
			const nextDate = new Date();
			nextDate.setUTCDate(nextDate.getUTCDate() + 30);

			const sub = createFakeSubscription("customer@example.com", {
				nextChargeAt: nextDate.toISOString(),
				intervalFrequency: 1,
				intervalUnit: "month",
			});

			const result = await provider.skipNext({
				subscriptionId: sub.id,
			});

			expect(result.success).toBe(true);
			const newNextDate = new Date(result.subscription.nextChargeAt!);
			const originalNextDate = new Date(sub.nextChargeAt!);
			expect(newNextDate.getTime()).toBeGreaterThan(originalNextDate.getTime());
			expect(result.message).toContain("Skipped next order");
		});
	});

	describe("delayNext", () => {
		it("should delay next order", async () => {
			const nextDate = new Date();
			nextDate.setUTCDate(nextDate.getUTCDate() + 7);

			const sub = createFakeSubscription("customer@example.com", {
				nextChargeAt: nextDate.toISOString(),
			});

			const result = await provider.delayNext({
				subscriptionId: sub.id,
				delayDays: 5,
			});

			expect(result.success).toBe(true);
			const newNextDate = new Date(result.subscription.nextChargeAt!);
			const originalNextDate = new Date(sub.nextChargeAt!);
			const daysDiff = Math.round(
				(newNextDate.getTime() - originalNextDate.getTime()) / (1000 * 60 * 60 * 24),
			);
			expect(daysDiff).toBe(5);
		});
	});

	describe("swapItems", () => {
		it("should swap items in subscription", async () => {
			const sub = createFakeSubscription("customer@example.com");

			const result = await provider.swapItems({
				subscriptionId: sub.id,
				oldVariantId: "var_123",
				newVariantId: "var_456",
			});

			expect(result.success).toBe(true);
			expect(result.subscription.metadata?.swappedFrom).toBe("var_123");
			expect(result.subscription.metadata?.swappedTo).toBe("var_456");
			expect(result.message).toContain("Swapped items");
		});
	});

	describe("applyDiscount", () => {
		it("should apply discount to subscription", async () => {
			const sub = createFakeSubscription("customer@example.com");

			const result = await provider.applyDiscount({
				subscriptionId: sub.id,
				discountCode: "SAVE20",
				discountPercentage: 20,
				orderCount: 3,
			});

			expect(result.success).toBe(true);
			expect(result.subscription.metadata?.discountCode).toBe("SAVE20");
			expect(result.subscription.metadata?.discountPercentage).toBe(20);
			expect(result.subscription.metadata?.discountOrderCount).toBe(3);
			expect(result.message).toContain("20% discount");
		});
	});
});

describe("createFakeSubscription", () => {
	beforeEach(() => {
		clearFakeSubscriptions();
	});

	it("should create a subscription with defaults", () => {
		const sub = createFakeSubscription("customer@example.com");

		expect(sub.id).toBeTruthy();
		expect(sub.provider).toBe("recharge");
		expect(sub.status).toBe("active");
		expect(sub.productTitle).toBe("Coffee Subscription");
		expect(sub.quantity).toBe(1);
		expect(sub.price).toBe(29.99);
		expect(sub.currency).toBe("USD");
		expect(sub.nextChargeAt).toBeTruthy();
	});

	it("should allow overrides", () => {
		const sub = createFakeSubscription("customer@example.com", {
			productTitle: "Tea Subscription",
			price: 19.99,
			status: "paused",
		});

		expect(sub.productTitle).toBe("Tea Subscription");
		expect(sub.price).toBe(19.99);
		expect(sub.status).toBe("paused");
	});

	it("should be retrievable by email", async () => {
		const provider = new FakeSubscriptionProvider();
		createFakeSubscription("customer@example.com");

		const subs = await provider.findByEmail("customer@example.com");
		expect(subs).toHaveLength(1);
	});
});

describe("clearFakeSubscriptions", () => {
	it("should clear all subscriptions", () => {
		clearFakeSubscriptions(); // Clear any existing state first
		
		createFakeSubscription("customer1@example.com");
		createFakeSubscription("customer2@example.com");

		expect(getAllFakeSubscriptions()).toHaveLength(2);

		clearFakeSubscriptions();

		expect(getAllFakeSubscriptions()).toHaveLength(0);
	});
});
