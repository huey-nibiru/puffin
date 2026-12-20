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

export type NewDeskResult =
	| { created: true }
	| { created: false; reason: "exists" };

/** Creates a signed-in account. A Shopify store is connected later, from Settings. */
export async function createAccountOnly(input: {
	email: string;
	password: string;
}): Promise<NewDeskResult> {
	const email = input.email.trim().toLowerCase();
	const passwordHash = await hashPassword(input.password);
	const name = deskNameFromEmail(email);

	try {
		return await withUnscopedTransaction(async (query) => {
			const existing = await query<{ id: string }>(
				`SELECT id FROM users WHERE email = $1 LIMIT 1`,
				[email],
			);
			if (existing[0]) return { created: false, reason: "exists" };

			const created = await query<{ id: string }>(
				`INSERT INTO users (email, name, password_hash, role, status, approved_at)
				 VALUES ($1, $2, $3, 'agent', 'active', now())
				 RETURNING id`,
				[email, name, passwordHash],
			);
			if (!created[0]?.id) throw new Error("Could not create the account");
			return { created: true };
		});
	} catch (error) {
		if (uniqueConstraint(error) === "users_email_idx") {
			return { created: false, reason: "exists" };
		}
		throw error;
	}
}

function deskNameFromEmail(email: string): string {
	const local = email.split("@")[0] ?? "";
	const words = local
		.replace(/[._+-]+/g, " ")
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.map((part) => part.slice(0, 1).toUpperCase() + part.slice(1));
	const name = words.join(" ").slice(0, 80);
	return name || "Desk";
}

export type SignupCodeResult =
	| { status: "sent" }
	| { status: "throttled" }
	| { status: "exists" };

export type SignupConfirmResult =
	| { status: "confirmed" }
	| { status: "exists" }
	| { status: "missing" }
	| { status: "mismatch" }
	| { status: "locked" };

/** Emails a code and does not create an admin until that code is confirmed. */
export async function sendSignupCode(email: string): Promise<SignupCodeResult> {
	const address = email.trim().toLowerCase();
	const existing = await unscopedQuery<{ id: string }>(
		`SELECT id FROM users WHERE email = $1 LIMIT 1`,
		[address],
	);
	if (existing[0]) return { status: "exists" };

	const pending = await unscopedQuery<{ created_at: Date }>(
		`SELECT created_at FROM signup_confirmations WHERE email = $1 LIMIT 1`,
		[address],
	);
	const createdAt = pending[0]?.created_at;
	if (createdAt && Date.now() - new Date(createdAt).getTime() < DELETION_RESEND_MS) {
		return { status: "throttled" };
	}

	const code = createDeletionCode();
	await unscopedQuery(
		`INSERT INTO signup_confirmations (email, code_hash, attempts, expires_at)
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
			subject: "Your Puffin confirmation code",
			bodyText: [
				"Use this code to finish creating your Puffin account:",
				"",
				code,
				"",
				"The code expires in 20 minutes. After you confirm it, you can sign in and connect a Shopify store from Settings.",
				"If you did not ask for this, ignore this email.",
			].join("\n"),
		});
	} catch (error) {
		await unscopedQuery(`DELETE FROM signup_confirmations WHERE email = $1`, [address]);
		throw error;
	}
	return { status: "sent" };
}

/** Turns a confirmed email into an active admin. A wrong code does not. */
export async function confirmSignupCode(input: {
	email: string;
	password: string;
	code: string;
}): Promise<SignupConfirmResult> {
	const address = input.email.trim().toLowerCase();
	const code = normalizeDeletionCode(input.code);
	if (!/^\d{6}$/.test(code)) return { status: "missing" };

	const [row] = await unscopedQuery<{
		code_hash: string;
		attempts: number;
		expires_at: Date;
	}>(
		`SELECT code_hash, attempts, expires_at
		 FROM signup_confirmations WHERE email = $1 LIMIT 1`,
		[address],
	);
	if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
		return { status: "missing" };
	}
	if (row.attempts >= DELETION_MAX_ATTEMPTS) return { status: "locked" };
	if (!deletionCodeMatches(code, row.code_hash)) {
		const attempts = row.attempts + 1;
		await unscopedQuery(
			`UPDATE signup_confirmations SET attempts = $2 WHERE email = $1`,
			[address, attempts],
		);
		return attempts >= DELETION_MAX_ATTEMPTS
			? { status: "locked" }
			: { status: "mismatch" };
	}

	const created = await createAccountOnly({
		email: address,
		password: input.password,
	});
	await unscopedQuery(`DELETE FROM signup_confirmations WHERE email = $1`, [address]);
	return created.created ? { status: "confirmed" } : { status: "exists" };
}

function uniqueConstraint(error: unknown): string | null {
	if (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		(error as { code?: unknown }).code === "23505"
	) {
		const constraint = (error as { constraint?: unknown }).constraint;
		return typeof constraint === "string" ? constraint : "unique";
	}
	return null;
}
