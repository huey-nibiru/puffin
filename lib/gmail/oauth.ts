import { createHmac, timingSafeEqual } from "node:crypto";
import { google } from "googleapis";
import { unscopedQuery } from "@/db";
import { upsertIntegrationEnv } from "@/lib/integration-env";
import {
	currentBrand,
	currentWorkspaceId,
	membershipsForUser,
	runWithWorkspace,
	workspaceIdForQuery,
} from "@/lib/workspace";
import { clearGmailClient } from "./client";
const GMAIL_REFRESH_TOKEN_KEY = "GOOGLE_GMAIL_REFRESH_TOKEN";
const STATE_TTL_MS = 10 * 60 * 1000;
const SCOPES = [
	"https://www.googleapis.com/auth/gmail.readonly",
	"https://www.googleapis.com/auth/gmail.modify",
];

type StatePayload = {
	uid: string;
	next: string;
	exp: number;
	workspaceId?: string;
};

export function gmailRedirectUri(request: Request): string {
	return `${appOrigin(request)}/api/gmail/callback`;
}

export function gmailAuthorizeUrl(options: {
	request: Request;
	userId: string;
	next: string;
	workspaceId?: string | null;
}): string {
	const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
	const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
	if (!clientId || !clientSecret) throw new Error("missing_config");

	const oauth2 = new google.auth.OAuth2(
		clientId,
		clientSecret,
		gmailRedirectUri(options.request),
	);
	const hint = currentBrand()?.gmailMailbox;
	return oauth2.generateAuthUrl({
		access_type: "offline",
		prompt: "select_account consent",
		...(hint ? { login_hint: hint } : {}),
		scope: SCOPES,
		include_granted_scopes: true,
		state: createState(options.userId, options.next, options.workspaceId),
	});
}

export async function completeGmailOAuth(options: {
	request: Request;
	code: string;
	state: string;
	sessionUserId: string;
	workspaceId?: string | null;
}): Promise<{ next: string; email: string; workspaceId: string }> {
	const statePayload = readState(options.state);
	if (!statePayload || statePayload.uid !== options.sessionUserId) {
		throw new Error("state");
	}

	const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
	const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
	if (!clientId || !clientSecret) throw new Error("missing_config");

	const oauth2 = new google.auth.OAuth2(
		clientId,
		clientSecret,
		gmailRedirectUri(options.request),
	);
	const { tokens } = await oauth2.getToken(options.code);
	const refreshToken = tokens.refresh_token?.trim();
	if (!refreshToken) throw new Error("no_refresh");

	oauth2.setCredentials(tokens);
	const gmail = google.gmail({ version: "v1", auth: oauth2 });
	const profile = await gmail.users.getProfile({ userId: "me" });
	const email = profile.data.emailAddress?.trim().toLowerCase() ?? "";
	if (!email) throw new Error("wrong_account");
	const workspaceId = await workspaceForUser(options.sessionUserId, [
		statePayload.workspaceId,
		options.workspaceId,
		currentWorkspaceId(),
		await workspaceIdForQuery(),
	]);
	if (!workspaceId) throw new Error("no_workspace");
	await runWithWorkspace(workspaceId, () =>
		upsertIntegrationEnv(
			GMAIL_REFRESH_TOKEN_KEY,
			refreshToken,
			options.sessionUserId,
		),
	);
	const saved = await unscopedQuery<{ ok: boolean }>(
		`SELECT EXISTS (
			SELECT 1 FROM integration_env
			WHERE workspace_id = $1 AND key = $2 AND length(value) > 0
		) AS ok`,
		[workspaceId, GMAIL_REFRESH_TOKEN_KEY],
	);
	if (!saved[0]?.ok) throw new Error("missing_config");
	await unscopedQuery(
		`UPDATE workspaces
		 SET gmail_mailbox = $2,
		     gmail_connected = true,
		     support_from_email = $2,
		     updated_at = now()
		 WHERE id = $1`,
		[workspaceId, email],
	);
	const { attachConnectedMailbox } = await import("@/lib/inboxes/service");
	await attachConnectedMailbox(workspaceId, email);
	clearGmailClient();
	return { next: statePayload.next, email, workspaceId };
}

export function gmailResultUrl(
	nextPath: string | null,
	status: string,
	reason?: string,
): string {
	const url = new URL(safeNextPath(nextPath), "http://puffin.local");
	url.searchParams.set("gmail", status);
	if (reason) url.searchParams.set("reason", reason);
	return `${url.pathname}${url.search}`;
}

function safeNextPath(value: string | null): string {
	if (!value || !value.startsWith("/") || value.startsWith("//")) {
		return "/integrations?app=gmail";
	}
	if (value.includes("://") || value.includes("\\")) {
		return "/integrations?app=gmail";
	}
	return value;
}

/** The signed-in user's store. A preferred id wins when they still belong to it. */
async function workspaceForUser(
	userId: string,
	preferred: Array<string | null | undefined>,
): Promise<string | null> {
	const memberships = await membershipsForUser(userId);
	if (memberships.length === 0) return null;
	const ids = new Set(memberships.map((membership) => membership.workspaceId));
	for (const id of preferred) {
		if (id && ids.has(id)) return id;
	}
	return memberships[0]?.workspaceId ?? null;
}

function createState(userId: string, next: string, workspaceId?: string | null): string {
	const payload: StatePayload = {
		uid: userId,
		next: safeNextPath(next),
		exp: Date.now() + STATE_TTL_MS,
		...(workspaceId ? { workspaceId } : {}),
	};
	const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
	const sig = createHmac("sha256", stateSecret())
		.update(body)
		.digest("base64url");
	return `${body}.${sig}`;
}

function readState(state: string): StatePayload | null {
	const [body, sig] = state.split(".");
	if (!body || !sig) return null;
	const expected = createHmac("sha256", stateSecret())
		.update(body)
		.digest("base64url");
	const left = Buffer.from(sig);
	const right = Buffer.from(expected);
	if (left.length !== right.length || !timingSafeEqual(left, right))
		return null;
	try {
		const payload = JSON.parse(
			Buffer.from(body, "base64url").toString("utf8"),
		) as StatePayload;
		if (!payload.uid || !payload.next || payload.exp < Date.now()) return null;
		return payload;
	} catch {
		return null;
	}
}

function stateSecret(): string {
	const secret =
		process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim();
	if (!secret) throw new Error("missing_config");
	return secret;
}

function appOrigin(request: Request): string {
	const envUrl =
		process.env.AUTH_URL?.trim() || process.env.NEXTAUTH_URL?.trim();
	if (envUrl) return envUrl.replace(/\/$/, "");
	const url = new URL(request.url);
	const forwardedHost = request.headers.get("x-forwarded-host");
	const host = forwardedHost || request.headers.get("host") || url.host;
	const proto =
		request.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
	return `${proto}://${host}`;
}
