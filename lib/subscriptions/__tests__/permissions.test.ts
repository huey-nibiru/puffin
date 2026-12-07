/**
 * Phase 5: Subscription permissions tests
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import {
	getSubscriptionLimits,
	isSubscriptionActionEnabled,
	validateSubscriptionAction,
} from "../permissions";

// Mock the integration env
vi.mock("@/lib/integration-env", () => ({
	integrationEnvValue: vi.fn().mockResolvedValue(null),
}));

// Mock the database
vi.mock("@/db", () => ({
	db: {
		select: vi.fn().mockReturnValue({
			from: vi.fn().mockReturnValue({
				where: vi.fn().mockResolvedValue([{ count: "0" }]),
			}),
		}),
	},
}));

vi.mock("@/db/schema", () => ({
	actions: {
		id: { eq: vi.fn() },
		type: "",
		status: "",
		executedAt: "",
		executionResult: "",
	},
}));

describe("getSubscriptionLimits", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		// Reset env vars
		delete process.env.SUBSCRIPTION_REQUIRE_APPROVAL;
		delete process.env.SUBSCRIPTION_ENABLED_ACTIONS;
		delete process.env.SUBSCRIPTION_DAILY_MAX_CANCELLATIONS;
		delete process.env.SUBSCRIPTION_DAILY_MAX_PAUSES;
	});

	it("should return default limits", async () => {
		const limits = await getSubscriptionLimits();

		expect(limits.requireApproval).toBe(true);
		expect(limits.enabledActions).toContain("cancel");
		expect(limits.enabledActions).toContain("pause");
		expect(limits.enabledActions).toContain("resume");
		expect(limits.dailyMaxCancellations).toBeNull();
		expect(limits.dailyMaxPauses).toBeNull();
	});

	it("should read from environment variables", async () => {
		process.env.SUBSCRIPTION_REQUIRE_APPROVAL = "false";
		process.env.SUBSCRIPTION_ENABLED_ACTIONS = "cancel,pause";
		process.env.SUBSCRIPTION_DAILY_MAX_CANCELLATIONS = "10";
		process.env.SUBSCRIPTION_DAILY_MAX_PAUSES = "20";

		const limits = await getSubscriptionLimits();

		expect(limits.requireApproval).toBe(false);
		expect(limits.enabledActions).toEqual(["cancel", "pause"]);
		expect(limits.dailyMaxCancellations).toBe(10);
		expect(limits.dailyMaxPauses).toBe(20);
	});

	it("should handle invalid env values gracefully", async () => {
		process.env.SUBSCRIPTION_ENABLED_ACTIONS = "invalid,cancel";
		process.env.SUBSCRIPTION_DAILY_MAX_CANCELLATIONS = "not-a-number";

		const limits = await getSubscriptionLimits();

		expect(limits.enabledActions).toContain("cancel");
		expect(limits.enabledActions).not.toContain("invalid");
		expect(limits.dailyMaxCancellations).toBeNull();
	});
});

describe("isSubscriptionActionEnabled", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		delete process.env.SUBSCRIPTION_ENABLED_ACTIONS;
	});

	it("should return true for enabled actions by default", async () => {
		expect(await isSubscriptionActionEnabled("cancel")).toBe(true);
		expect(await isSubscriptionActionEnabled("pause")).toBe(true);
		expect(await isSubscriptionActionEnabled("resume")).toBe(true);
	});

	it("should respect custom enabled actions", async () => {
		process.env.SUBSCRIPTION_ENABLED_ACTIONS = "cancel,pause";

		expect(await isSubscriptionActionEnabled("cancel")).toBe(true);
		expect(await isSubscriptionActionEnabled("pause")).toBe(true);
		expect(await isSubscriptionActionEnabled("resume")).toBe(false);
	});
});

describe("validateSubscriptionAction", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		delete process.env.SUBSCRIPTION_ENABLED_ACTIONS;
		delete process.env.SUBSCRIPTION_DAILY_MAX_CANCELLATIONS;
		delete process.env.SUBSCRIPTION_DAILY_MAX_PAUSES;
	});

	it("should allow enabled actions", async () => {
		const result = await validateSubscriptionAction("cancel");

		expect(result.allowed).toBe(true);
		expect(result.reason).toBeUndefined();
	});

	it("should block disabled actions", async () => {
		process.env.SUBSCRIPTION_ENABLED_ACTIONS = "pause";

		const result = await validateSubscriptionAction("cancel");

		expect(result.allowed).toBe(false);
		expect(result.reason).toContain("not enabled");
	});

	it("should enforce daily cancellation limits", async () => {
		// parsePositiveInt returns null for 0, so use 1 and mock count as 1
		process.env.SUBSCRIPTION_DAILY_MAX_CANCELLATIONS = "1";
		
		// Mock the database to return count of 1 (at limit)
		const { db } = await import("@/db");
		vi.mocked(db.select).mockReturnValue({
			from: vi.fn().mockReturnValue({
				where: vi.fn().mockResolvedValue([{ count: "1" }]),
			}),
		} as any);

		const result = await validateSubscriptionAction("cancel");

		expect(result.allowed).toBe(false);
		expect(result.reason).toContain("Daily cancellation limit");
	});

	it("should enforce daily pause limits", async () => {
		process.env.SUBSCRIPTION_DAILY_MAX_PAUSES = "1";
		
		// Mock the database to return count of 1 (at limit)
		const { db } = await import("@/db");
		vi.mocked(db.select).mockReturnValue({
			from: vi.fn().mockReturnValue({
				where: vi.fn().mockResolvedValue([{ count: "1" }]),
			}),
		} as any);

		const result = await validateSubscriptionAction("pause");

		expect(result.allowed).toBe(false);
		expect(result.reason).toContain("Daily pause limit");
	});

	it("should allow actions when under daily limits", async () => {
		process.env.SUBSCRIPTION_DAILY_MAX_CANCELLATIONS = "10";

		// Mock returns count of 0, so we're under the limit
		const result = await validateSubscriptionAction("cancel");

		expect(result.allowed).toBe(true);
	});
});
