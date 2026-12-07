/**
 * Phase 5: Subscription registry tests
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import {
	getSubscriptionProvider,
	getEnabledProviders,
	findAllSubscriptions,
	getProviderCapabilities,
	useFakeProviders,
} from "../registry";
import { FakeSubscriptionProvider, createFakeSubscription, clearFakeSubscriptions } from "../fake-provider";

// Mock integration env
vi.mock("@/lib/integration-env", () => ({
	integrationEnvValue: vi.fn().mockResolvedValue(null),
}));

describe("useFakeProviders", () => {
	beforeEach(() => {
		delete process.env.USE_FAKE_SUBSCRIPTIONS;
		delete process.env.USE_FAKE_CHANNELS;
		delete process.env.LLM_PROVIDER;
	});

	it("should return true when USE_FAKE_SUBSCRIPTIONS is true", async () => {
		process.env.USE_FAKE_SUBSCRIPTIONS = "true";
		expect(await useFakeProviders()).toBe(true);
	});

	it("should return true when USE_FAKE_CHANNELS is true", async () => {
		process.env.USE_FAKE_CHANNELS = "true";
		expect(await useFakeProviders()).toBe(true);
	});

	it("should return true when LLM_PROVIDER is fake", async () => {
		process.env.LLM_PROVIDER = "fake";
		expect(await useFakeProviders()).toBe(true);
	});

	it("should return false otherwise", async () => {
		expect(await useFakeProviders()).toBe(false);
	});
});

describe("getSubscriptionProvider", () => {
	beforeEach(() => {
		process.env.USE_FAKE_SUBSCRIPTIONS = "true";
	});

	it("should return fake provider in test mode", async () => {
		const provider = await getSubscriptionProvider("recharge");

		expect(provider).toBeInstanceOf(FakeSubscriptionProvider);
		expect(provider.provider).toBe("recharge");
	});

	it("should return correct provider for each type", async () => {
		const recharge = await getSubscriptionProvider("recharge");
		const loop = await getSubscriptionProvider("loop");
		const skio = await getSubscriptionProvider("skio");

		expect(recharge.provider).toBe("recharge");
		expect(loop.provider).toBe("loop");
		expect(skio.provider).toBe("skio");
	});
});

describe("getEnabledProviders", () => {
	beforeEach(() => {
		process.env.USE_FAKE_SUBSCRIPTIONS = "true";
	});

	it("should return fake providers in test mode", async () => {
		const providers = await getEnabledProviders();

		expect(providers.length).toBeGreaterThan(0);
		expect(providers[0]).toBeInstanceOf(FakeSubscriptionProvider);
	});

	it("should return all configured providers", async () => {
		const providers = await getEnabledProviders();

		const providerNames = providers.map((p) => p.provider);
		expect(providerNames).toContain("recharge");
		expect(providerNames).toContain("loop");
		expect(providerNames).toContain("skio");
	});
});

describe("findAllSubscriptions", () => {
	beforeEach(() => {
		process.env.USE_FAKE_SUBSCRIPTIONS = "true";
		clearFakeSubscriptions();
	});

	it("should find subscriptions across all providers", async () => {
		createFakeSubscription("customer@example.com", { provider: "recharge" });
		createFakeSubscription("customer@example.com", { provider: "loop" });

		const subs = await findAllSubscriptions("customer@example.com");

		expect(subs.length).toBeGreaterThanOrEqual(2);
		const providers = subs.map((s) => s.provider);
		expect(providers).toContain("recharge");
		expect(providers).toContain("loop");
	});

	it("should sort subscriptions by status", async () => {
		createFakeSubscription("customer@example.com", { status: "cancelled", provider: "recharge" });
		createFakeSubscription("customer@example.com", { status: "active", provider: "loop" });

		const subs = await findAllSubscriptions("customer@example.com");

		// Active subscriptions should come first
		const activeIndex = subs.findIndex((s) => s.status === "active");
		const cancelledIndex = subs.findIndex((s) => s.status === "cancelled");

		if (activeIndex !== -1 && cancelledIndex !== -1) {
			expect(activeIndex).toBeLessThan(cancelledIndex);
		}
	});

	it("should return empty array for unknown email", async () => {
		const subs = await findAllSubscriptions("unknown@example.com");
		expect(subs).toHaveLength(0);
	});
});

describe("getProviderCapabilities", () => {
	beforeEach(() => {
		process.env.USE_FAKE_SUBSCRIPTIONS = "true";
	});

	it("should return capabilities for fake provider", async () => {
		const caps = await getProviderCapabilities("recharge");

		expect(caps.cancel).toBe(true);
		expect(caps.pause).toBe(true);
		expect(caps.resume).toBe(true);
		expect(caps.skipNext).toBe(true);
		expect(caps.delayNext).toBe(true);
		expect(caps.swapItems).toBe(true);
		expect(caps.applyDiscount).toBe(true);
	});

	it("should work for different providers", async () => {
		const rechargeCaps = await getProviderCapabilities("recharge");
		const loopCaps = await getProviderCapabilities("loop");
		const skioCaps = await getProviderCapabilities("skio");

		expect(rechargeCaps).toBeTruthy();
		expect(loopCaps).toBeTruthy();
		expect(skioCaps).toBeTruthy();
	});
});
