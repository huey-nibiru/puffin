import { describe, expect, it } from "vitest";
import {
	createDeletionCode,
	deletionCodeMatches,
	hashDeletionCode,
	normalizeDeletionCode,
} from "./account-deletion";

describe("account deletion codes", () => {
	it("issues a 6-digit code", () => {
		expect(createDeletionCode()).toMatch(/^\d{6}$/);
	});

	it("matches the emailed code and rejects a different one", () => {
		const stored = hashDeletionCode("042813");
		expect(deletionCodeMatches("042813", stored)).toBe(true);
		expect(deletionCodeMatches("042814", stored)).toBe(false);
	});

	it("rejects a stored value that is not a salted hash", () => {
		expect(deletionCodeMatches("042813", "not-a-hash")).toBe(false);
		expect(deletionCodeMatches("042813", "")).toBe(false);
	});

	it("strips spaces from a pasted code", () => {
		expect(normalizeDeletionCode(" 042 813 ")).toBe("042813");
	});
});
