/**
 * Tests for translation services.
 */

import { describe, it, expect, beforeAll } from "@jest/globals";
import {
	detectLanguage,
	translateText,
	getLanguageName,
	isLanguageSupported,
} from "../translation";

// Set fake provider for deterministic tests
beforeAll(() => {
	process.env.LLM_PROVIDER = "fake";
});

describe("detectLanguage", () => {
	it("should detect English as default", async () => {
		const result = await detectLanguage("Hello, how can I help you?");
		expect(result).toBe("en");
	});

	it("should handle empty input", async () => {
		const result = await detectLanguage("");
		expect(result).toBe("en");
	});
});

describe("translateText", () => {
	it("should translate text", async () => {
		const result = await translateText("Hello", "es");
		expect(result).toBeTruthy();
		expect(typeof result).toBe("string");
	});

	it("should return original for English target without source", async () => {
		const result = await translateText("Hello", "en");
		expect(result).toBe("Hello");
	});
});

describe("getLanguageName", () => {
	it("should return English name", () => {
		expect(getLanguageName("en")).toBe("English");
	});

	it("should return Spanish name", () => {
		expect(getLanguageName("es")).toBe("Spanish");
	});

	it("should return code for unknown language", () => {
		expect(getLanguageName("xyz" as any)).toBe("xyz");
	});
});

describe("isLanguageSupported", () => {
	it("should return true for English", () => {
		expect(isLanguageSupported("en")).toBe(true);
	});

	it("should return true for Spanish", () => {
		expect(isLanguageSupported("es")).toBe(true);
	});

	it("should return false for unknown language", () => {
		expect(isLanguageSupported("xyz")).toBe(false);
	});
});
