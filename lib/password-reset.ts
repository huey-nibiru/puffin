import { unscopedQuery, withUnscopedTransaction } from "@/db";
import {
	DELETION_CODE_TTL_MS,
	DELETION_MAX_ATTEMPTS,
	DELETION_RESEND_MS,
	createDeletionCode,
	deletionCodeMatches,
	hashDeletionCode,
	normalizeDeletionCode,
} from "@/lib/account-deletion";
import { sendPlatformEmail } from "@/lib/gmail/platform-mail";
import { hashPassword } from "@/lib/password";

export type PasswordResetConfirmResult =
	| { status: "confirmed" }
	| { status: "missing" }
	| { status: "mismatch" }
	| { status: "locked" };

/**
 * Emails a code when this address already has an account.
 * An unknown address is a no-op so the caller can show one response either way.
 * A signup confirmation code lives in a different table and cannot reset a password.
 */
export async function sendPasswordResetCode(email: string): Promise<void> {
	const address = email.trim().toLowerCase();
	const existing = await unscopedQuery<{ id: string }>(
		`SELECT id FROM users WHERE email = $1 LIMIT 1`,
		[address],
	);
	if (!existing[0]) return;

	const pending = await unscopedQuery<{ created_at: Date }>(
		`SELECT created_at FROM password_reset_codes WHERE email = $1 LIMIT 1`,
		[address],
	);
	const createdAt = pending[0]?.created_at;
	if (createdAt && Date.now() - new Date(createdAt).getTime() < DELETION_RESEND_MS) {
		return;
	}

	const code = createDeletionCode();
	await unscopedQuery(
		`INSERT INTO password_reset_codes (email, code_hash, attempts, expires_at)
		 VALUES ($1, $2, 0, $3)
		 ON CONFLICT (email) DO UPDATE
		 SET code_hash = EXCLUDED.code_hash,
		     attempts = 0,
		     expires_at = EXCLUDED.expires_at,
		     created_at = now()`,
		[address, hashDeletionCode(code), new Date(Date.now() + DELETION_CODE_TTL_MS).toISOString()],
	);

	try {
		await sendPlatformEmail({
			toEmail: address,
			subject: "Your Puffin password reset code",
			bodyText: [
				"Use this code to choose a new Puffin password:",
				"",
				code,
				"",
				"The code expires in 20 minutes. If you did not ask to reset your password, ignore this email.",
			].join("\n"),
		});
	} catch (error) {
		await unscopedQuery(`DELETE FROM password_reset_codes WHERE email = $1`, [address]);
		throw error;
	}
}

/** Replaces the password when the emailed code matches. Does not create an account. */
export async function confirmPasswordReset(input: {
	email: string;
	password: string;
	code: string;
}): Promise<PasswordResetConfirmResult> {
	const address = input.email.trim().toLowerCase();
	const code = normalizeDeletionCode(input.code);
	if (!/^\d{6}$/.test(code)) return { status: "missing" };

	const passwordHash = await hashPassword(input.password);
	return withUnscopedTransaction(async (query) => {
		const [row] = await query<{
			code_hash: string;
			attempts: number;
			expires_at: Date;
		}>(
			`SELECT code_hash, attempts, expires_at
			 FROM password_reset_codes WHERE email = $1
			 FOR UPDATE`,
			[address],
		);
		if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
			return { status: "missing" };
		}
		if (row.attempts >= DELETION_MAX_ATTEMPTS) return { status: "locked" };
		if (!deletionCodeMatches(code, row.code_hash)) {
			const attempts = row.attempts + 1;
			await query(
				`UPDATE password_reset_codes SET attempts = $2 WHERE email = $1`,
				[address, attempts],
			);
			return attempts >= DELETION_MAX_ATTEMPTS
				? { status: "locked" }
				: { status: "mismatch" };
		}

		const updated = await query<{ id: string }>(
			`UPDATE users
			 SET password_hash = $2, updated_at = now()
			 WHERE email = $1
			 RETURNING id`,
			[address, passwordHash],
		);
		await query(`DELETE FROM password_reset_codes WHERE email = $1`, [address]);
		return updated[0] ? { status: "confirmed" } : { status: "missing" };
	});
}
