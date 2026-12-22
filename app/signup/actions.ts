"use server";

import { isRedirectError } from "next/dist/client/components/redirect-error";
import { forgetMemberships, signIn } from "@/lib/auth";
import { DEFAULT_DESK_PATH } from "@/lib/desk-path";
import { passwordError } from "@/lib/password";
import { confirmSignupCode, sendSignupCode } from "@/lib/signup";

export type SignupState = {
	error?: string;
	existing?: boolean;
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

function accountFields(formData: FormData): { email: string; password: string } | SignupState {
	const email = normalizeEmail(String(formData.get("email") ?? ""));
	const password = String(formData.get("password") ?? "");
	if (!email) return { error: "Enter your email.", at: Date.now() };
	if (!isValidEmail(email)) return { error: "Enter a valid email address.", at: Date.now() };
	if (!password) return { error: "Enter a password.", at: Date.now() };
	const invalid = passwordError(password);
	if (invalid) return { error: invalid, at: Date.now() };
	return { email, password };
}

function isAccount(value: { email: string; password: string } | SignupState): value is {
	email: string;
	password: string;
} {
	return "email" in value && "password" in value && !("error" in value);
}

export async function createAccount(
	_prev: SignupState,
	formData: FormData,
): Promise<SignupState> {
	const fields = accountFields(formData);
	if (!isAccount(fields)) return fields;
	const confirm = String(formData.get("confirm") ?? "");
	if (!confirm) return { error: "Confirm your password.", at: Date.now() };
	if (confirm !== fields.password) return { error: "Passwords don't match.", at: Date.now() };

	try {
		const result = await sendSignupCode(fields.email);
		if (result.status === "exists") {
			return { error: "This email already has an account.", existing: true, at: Date.now() };
		}
		if (result.status === "throttled") {
			return {
				sent: true,
				email: fields.email,
				error: "A code was just sent. Check your email, or wait a minute to send another.",
				at: Date.now(),
			};
		}
		return { sent: true, email: fields.email, at: Date.now() };
	} catch (error) {
		console.error("[signup] confirmation email failed", error);
		return {
			error: "The confirmation email could not be sent. Try again in a minute.",
			at: Date.now(),
		};
	}
}

export async function confirmSignup(
	_prev: SignupState,
	formData: FormData,
): Promise<SignupState> {
	const fields = accountFields(formData);
	if (!isAccount(fields)) return fields;
	const code = String(formData.get("code") ?? "").replace(/\s+/g, "");
	if (!/^\d{6}$/.test(code)) {
		return {
			sent: true,
			email: fields.email,
			error: "Enter the 6-digit code from the email.",
			at: Date.now(),
		};
	}

	let result: Awaited<ReturnType<typeof confirmSignupCode>>;
	try {
		result = await confirmSignupCode({
			email: fields.email,
			password: fields.password,
			code,
		});
	} catch (error) {
		console.error("[signup] could not confirm account", error);
		return {
			error: "Could not create the account. Try again.",
			sent: true,
			email: fields.email,
			at: Date.now(),
		};
	}

	if (result.status === "exists") {
		return { error: "This email already has an account.", existing: true, at: Date.now() };
	}
	if (result.status === "missing") {
		return {
			sent: true,
			email: fields.email,
			error: "That code expired. Send a new one.",
			at: Date.now(),
		};
	}
	if (result.status === "locked") {
		return {
			sent: true,
			email: fields.email,
			error: "That code was entered too many times. Send a new one.",
			at: Date.now(),
		};
	}
	if (result.status === "mismatch") {
		return { sent: true, email: fields.email, error: "That code doesn't match.", at: Date.now() };
	}

	forgetMemberships(fields.email);
	try {
		await signIn("credentials", {
			email: fields.email,
			password: fields.password,
			redirectTo: DEFAULT_DESK_PATH,
		});
	} catch (error) {
		if (isRedirectError(error)) throw error;
		console.error("[signup] account created but sign-in failed", error);
		return {
			error: "The account was created. Sign in with that email and password.",
			existing: true,
			at: Date.now(),
		};
	}
	return {};
}
