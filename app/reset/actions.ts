"use server";

import { isRedirectError } from "next/dist/client/components/redirect-error";
import { forgetMemberships, signIn } from "@/lib/auth";
import { DEFAULT_DESK_PATH } from "@/lib/desk-path";
import { passwordError } from "@/lib/password";
import { confirmPasswordReset, sendPasswordResetCode } from "@/lib/password-reset";

export type ResetState = {
	error?: string;
	sent?: boolean;
	email?: string;
	at?: number;
};

function normalizeEmail(value: string): string {
	return value.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
	return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function requestPasswordReset(
	_prev: ResetState,
	formData: FormData,
): Promise<ResetState> {
	const email = normalizeEmail(String(formData.get("email") ?? ""));
	if (!email) return { error: "Enter your email.", at: Date.now() };
	if (!isValidEmail(email)) return { error: "Enter a valid email address.", at: Date.now() };

	try {
		await sendPasswordResetCode(email);
	} catch (error) {
		console.error("[reset] confirmation email failed", error);
		return {
			error: "The reset email could not be sent. Try again in a minute.",
			at: Date.now(),
		};
	}
	return { sent: true, email, at: Date.now() };
}

export async function confirmPasswordResetAction(
	_prev: ResetState,
	formData: FormData,
): Promise<ResetState> {
	const email = normalizeEmail(String(formData.get("email") ?? ""));
	const password = String(formData.get("password") ?? "");
	const confirm = String(formData.get("confirm") ?? "");
	if (!email || !isValidEmail(email)) {
		return { error: "Enter a valid email address.", at: Date.now() };
	}
	if (!password) return { sent: true, email, error: "Enter a password.", at: Date.now() };
	const invalid = passwordError(password);
	if (invalid) return { sent: true, email, error: invalid, at: Date.now() };
	if (!confirm) return { sent: true, email, error: "Confirm your password.", at: Date.now() };
	if (confirm !== password) {
		return { sent: true, email, error: "Passwords don't match.", at: Date.now() };
	}

	const code = String(formData.get("code") ?? "").replace(/\s+/g, "");
	if (!/^\d{6}$/.test(code)) {
		return {
			sent: true,
			email,
			error: "Enter the 6-digit code from the email.",
			at: Date.now(),
		};
	}

	let result: Awaited<ReturnType<typeof confirmPasswordReset>>;
	try {
		result = await confirmPasswordReset({ email, password, code });
	} catch (error) {
		console.error("[reset] could not reset password", error);
		return {
			sent: true,
			email,
			error: "Could not reset the password. Try again.",
			at: Date.now(),
		};
	}

	if (result.status === "missing") {
		return { sent: true, email, error: "That code expired. Send a new one.", at: Date.now() };
	}
	if (result.status === "locked") {
		return {
			sent: true,
			email,
			error: "That code was entered too many times. Send a new one.",
			at: Date.now(),
		};
	}
	if (result.status === "mismatch") {
		return { sent: true, email, error: "That code doesn't match.", at: Date.now() };
	}

	forgetMemberships(email);
	try {
		await signIn("credentials", {
			email,
			password,
			redirectTo: DEFAULT_DESK_PATH,
		});
	} catch (error) {
		if (isRedirectError(error)) throw error;
		console.error("[reset] password changed but sign-in failed", error);
		return {
			error: "The password was reset. Sign in with that email and password.",
			at: Date.now(),
		};
	}
	return {};
}
