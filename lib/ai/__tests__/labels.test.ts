/**
 * Tests for auto-labeling system.
 */

import { describe, it, expect, beforeAll } from "@jest/globals";
import { generateTicketLabels, getAvailableLabels } from "../labels";

// Set fake provider for deterministic tests
beforeAll(() => {
	process.env.LLM_PROVIDER = "fake";
});

describe("getAvailableLabels", () => {
	it("should return default labels", () => {
		const labels = getAvailableLabels();
		expect(Array.isArray(labels)).toBe(true);
		expect(labels.length).toBeGreaterThan(0);
		expect(labels).toContain("where-is-my-order");
		expect(labels).toContain("damaged-item");
	});

	it("should return configured labels when set", () => {
		process.env.TICKET_LABELS = "custom-label,another-label";
		const labels = getAvailableLabels();
		expect(labels).toEqual(["custom-label", "another-label"]);
		delete process.env.TICKET_LABELS;
	});
});

describe("generateTicketLabels", () => {
	it("should generate labels for WISMO ticket", async () => {
		const labels = await generateTicketLabels({
			category: "wismo",
			message: "Where is my order?",
			customerEmail: "test@example.com",
			orderId: "123",
			priority: "normal",
		});

		expect(Array.isArray(labels)).toBe(true);
		expect(labels.length).toBeGreaterThan(0);
		expect(labels.length).toBeLessThanOrEqual(5);
	});

	it("should generate labels for damaged item", async () => {
		const labels = await generateTicketLabels({
			category: "damaged_item",
			message: "My order arrived damaged",
			customerEmail: "test@example.com",
			orderId: "123",
			priority: "high",
		});

		expect(Array.isArray(labels)).toBe(true);
		expect(labels).toContain("damaged-item");
	});

	it("should add urgent label for high priority", async () => {
		const labels = await generateTicketLabels({
			category: "refund_request",
			message: "I need a refund immediately",
			customerEmail: "test@example.com",
			orderId: null,
			priority: "urgent",
		});

		expect(labels).toContain("urgent");
	});

	it("should handle tickets without orders", async () => {
		const labels = await generateTicketLabels({
			category: "general_inquiry",
			message: "I have a question",
			customerEmail: "test@example.com",
			orderId: null,
			priority: "normal",
		});

		expect(Array.isArray(labels)).toBe(true);
	});
});
