/**
 * Tests for LLM provider abstraction.
 */

import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import { getProvider, generateCompletion } from "../provider";

describe("getProvider", () => {
	it("should default to anthropic", () => {
		delete process.env.LLM_PROVIDER;
		expect(getProvider()).toBe("anthropic");
	});

	it("should return fake when configured", () => {
		process.env.LLM_PROVIDER = "fake";
		expect(getProvider()).toBe("fake");
	});
});

describe("generateCompletion with fake provider", () => {
	beforeAll(() => {
		process.env.LLM_PROVIDER = "fake";
	});

	afterAll(() => {
		delete process.env.LLM_PROVIDER;
	});

	it("should generate a response", async () => {
		const response = await generateCompletion(
			[{ role: "user", content: "Hello" }],
			{ maxTokens: 100 },
		);

		expect(response).toBeDefined();
		expect(response.content).toBeTruthy();
		expect(typeof response.content).toBe("string");
	});

	it("should return translation response for translation requests", async () => {
		const response = await generateCompletion(
			[{ role: "user", content: "Translate this text" }],
			{ maxTokens: 100 },
		);

		expect(response.content).toContain("Translated");
	});

	it("should return summary for summary requests", async () => {
		const response = await generateCompletion(
			[{ role: "user", content: "Summarize this ticket" }],
			{ maxTokens: 100 },
		);

		expect(response.content).toBeTruthy();
	});

	it("should include usage statistics", async () => {
		const response = await generateCompletion(
			[{ role: "user", content: "Test" }],
			{},
		);

		expect(response.usage).toBeDefined();
		expect(response.usage?.inputTokens).toBeGreaterThan(0);
		expect(response.usage?.outputTokens).toBeGreaterThan(0);
	});
});
