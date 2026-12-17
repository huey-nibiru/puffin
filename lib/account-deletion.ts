import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const DELETION_CODE_TTL_MS = 20 * 60 * 1000;
export const DELETION_MAX_ATTEMPTS = 5;
export const DELETION_RESEND_MS = 60 * 1000;

export function createDeletionCode(): string {
	return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function normalizeDeletionCode(value: string): string {
	return value.replace(/\s+/g, "");
}

/** Salted hash. The emailed code is never stored. */
export function hashDeletionCode(code: string): string {
	const salt = randomBytes(16).toString("hex");
	const digest = createHash("sha256").update(`${salt}:${code}`).digest("hex");
	return `${salt}:${digest}`;
}

export function deletionCodeMatches(code: string, stored: string): boolean {
	const separator = stored.indexOf(":");
	if (separator <= 0) return false;
	const salt = stored.slice(0, separator);
	const digest = stored.slice(separator + 1);
	if (!/^[0-9a-f]+$/i.test(digest) || digest.length % 2 !== 0) return false;
	const actual = createHash("sha256").update(`${salt}:${code}`).digest("hex");
	const left = Buffer.from(actual, "hex");
	const right = Buffer.from(digest, "hex");
	if (left.length !== right.length) return false;
	return timingSafeEqual(left, right);
}
