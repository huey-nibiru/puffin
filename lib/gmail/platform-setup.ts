import { timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { NextResponse } from "next/server";
import { google } from "googleapis";

export const PLATFORM_MAILBOX = "hello@drinknooly.com";
const STATE_PATH = "/tmp/puffin-platform-gmail-state";
const RESULT_PATH = "/tmp/puffin-platform-gmail-result";
const SCOPES = [
	"https://www.googleapis.com/auth/gmail.readonly",
	"https://www.googleapis.com/auth/gmail.modify",
];

/** Dev-only: save a refresh token for the platform mailbox. Production ignores this. */
export async function completePlatformGmailSetup(
	request: Request,
): Promise<NextResponse | null> {
	if (process.env.NODE_ENV === "production") return null;
	const url = new URL(request.url);
	const state = url.searchParams.get("state") ?? "";
	const expected = readExpectedState();
	if (!expected || !safeEqual(state, expected)) return null;

	const fail = (message: string) =>
		new NextResponse(message, {
			status: 400,
			headers: { "Content-Type": "text/plain; charset=utf-8" },
		});

	const oauthError = url.searchParams.get("error");
	if (oauthError) return fail(`Google did not connect the mailbox (${oauthError}).`);
	const code = url.searchParams.get("code");
	if (!code) return fail("Google did not return a code.");

	const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
	const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
	if (!clientId || !clientSecret) return fail("Google OAuth is not configured.");

	const redirectUri = `${url.origin}/api/gmail/callback`;
	const oauth2 = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
	try {
		const { tokens } = await oauth2.getToken(code);
		oauth2.setCredentials(tokens);
		const profile = await google.gmail({ version: "v1", auth: oauth2 }).users.getProfile({
			userId: "me",
		});
		const email = profile.data.emailAddress?.trim().toLowerCase() ?? "";
		const refreshToken = tokens.refresh_token?.trim();
		if (email !== PLATFORM_MAILBOX) {
			note(`wrong-mailbox ${email || "unknown"}`);
			return fail(`Sign in as ${PLATFORM_MAILBOX}. Google signed in ${email || "another account"}.`);
		}
		if (!refreshToken) {
			note("no-refresh-token");
			return fail(
				"Google did not return a refresh token. Remove Puffin's access at https://myaccount.google.com/permissions and try again.",
			);
		}
		upsertEnv("GOOGLE_GMAIL_REFRESH_TOKEN", refreshToken);
		rmSync(STATE_PATH, { force: true });
		console.log(`[signup] platform mailbox connected: ${email}`);
		return new NextResponse(
			`Connected ${email}. You can close this tab and request a new confirmation code.`,
			{ headers: { "Content-Type": "text/plain; charset=utf-8" } },
		);
	} catch (error) {
		const message = error instanceof Error ? error.message : "token exchange failed";
		note(`exchange-failed ${message}`);
		return fail("The mailbox could not be connected. Try again.");
	}
}

function note(message: string) {
	console.error(`[signup] platform mailbox: ${message}`);
	try {
		writeFileSync(RESULT_PATH, message);
	} catch {
		// The browser response still explains the failure.
	}
}

function readExpectedState(): string {
	try {
		if (!existsSync(STATE_PATH)) return "";
		return readFileSync(STATE_PATH, "utf8").trim();
	} catch {
		return "";
	}
}

function safeEqual(left: string, right: string): boolean {
	const a = Buffer.from(left);
	const b = Buffer.from(right);
	return a.length === b.length && timingSafeEqual(a, b);
}

function upsertEnv(key: string, value: string) {
	const path = ".env";
	const raw = existsSync(path) ? readFileSync(path, "utf8") : "";
	const line = `${key}="${value.replaceAll('"', '\\"')}"`;
	const pattern = new RegExp(`^${key}=.*$`, "m");
	const next = pattern.test(raw)
		? raw.replace(pattern, line)
		: `${raw.replace(/\s*$/, "")}\n${line}\n`;
	writeFileSync(path, next);
}

export function platformGmailScopes(): string[] {
	return SCOPES;
}
