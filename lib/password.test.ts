import { describe, it, expect } from "vitest";
import { passwordError, hashPassword, verifyPassword } from "./password";

describe("passwordError", () => {
	it("should return error for short passwords", () => {
		const error = passwordError("short");
		expect(error).toBe("Use at least 8 characters.");
	});

	it("should return error for too long passwords", () => {
		const longPassword = "a".repeat(201);
		const error = passwordError(longPassword);
		expect(error).toBe("That password is too long.");
	});

	it("should return null for valid passwords", () => {
		expect(passwordError("validpassword")).toBeNull();
		expect(passwordError("12345678")).toBeNull();
		expect(passwordError("aVeryLongButValidPassword123!@#")).toBeNull();
	});
});

describe("hashPassword and verifyPassword", () => {
	it("should hash a password and verify it correctly", async () => {
		const password = "mySecurePassword123!";
		const hashed = await hashPassword(password);
		
		expect(hashed).toMatch(/^scrypt\$/);
		expect(hashed.split("$")).toHaveLength(3);
		
		const isValid = await verifyPassword(password, hashed);
		expect(isValid).toBe(true);
	});

	it("should fail verification with wrong password", async () => {
		const password = "correctPassword";
		const hashed = await hashPassword(password);
		
		const isValid = await verifyPassword("wrongPassword", hashed);
		expect(isValid).toBe(false);
	});

	it("should fail verification with invalid hash format", async () => {
		const isValid = await verifyPassword("password", "invalid_hash");
		expect(isValid).toBe(false);
	});

	it("should generate different hashes for same password", async () => {
		const password = "samePassword";
		const hash1 = await hashPassword(password);
		const hash2 = await hashPassword(password);
		
		expect(hash1).not.toBe(hash2);
		
		// But both should verify correctly
		expect(await verifyPassword(password, hash1)).toBe(true);
		expect(await verifyPassword(password, hash2)).toBe(true);
	});
});
