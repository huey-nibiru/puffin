import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;

export function passwordError(password: string): string | null {
	if (password.length < 8) return "Use at least 8 characters.";
	if (password.length > 200) return "That password is too long.";
	return null;
}

export async function hashPassword(password: string): Promise<string> {
	const salt = randomBytes(16).toString("hex");
	const derived = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;
	return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(
	password: string,
	stored: string,
): Promise<boolean> {
	const [scheme, salt, hash] = stored.split("$");
	if (scheme !== "scrypt" || !salt || !hash) return false;
	const derived = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;
	const expected = Buffer.from(hash, "hex");
	if (expected.length !== derived.length) return false;
	return timingSafeEqual(expected, derived);
}
