import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { slackInstallations, users } from "@/db/schema";
import { integrationEnvValue } from "@/lib/integration-env";

const USER_SCOPES = [
	"channels:read",
	"groups:read",
	"chat:write",
	"users:read",
];
/** Requested only until the workspace has a bot token, so the app is installed once. */
const BOT_SCOPES = [
	"chat:write",
	"channels:read",
	"groups:read",
	"channels:join",
	"users:read",
];
const STATE_TTL_MS = 10 * 60 * 1000;

type StatePayload = {
	uid: string;
	next: string;
	exp: number;
};

type SlackOAuthResponse = {
	ok?: boolean;
	error?: string;
	access_token?: string;
	token_type?: string;
	team?: { id?: string; name?: string };
	authed_user?: {
		id?: string;
		access_token?: string;
		scope?: string;
	};
};

export async function isSlackOAuthConfigured(): Promise<boolean> {
	return Boolean((await slackClientId()) && (await slackClientSecret()));
}

export async function slackClientId(): Promise<string | null> {
	return integrationEnvValue("SLACK_CLIENT_ID");
}

async function slackClientSecret(): Promise<string | null> {
	return integrationEnvValue("SLACK_CLIENT_SECRET");
}

export function slackRedirectUri(request: Request): string {
	const explicit = process.env.SLACK_REDIRECT_URI?.trim();
	if (explicit) return explicit;
	return `${appOrigin(request)}/api/slack/callback`;
}

export async function slackAuthorizeUrl(options: {
	request: Request;
	userId: string;
	next: string;
}): Promise<string> {
	const clientId = await slackClientId();
	if (!clientId || !(await slackClientSecret())) {
		throw new Error("missing_config");
	}

	const installation = await getSlackInstallation();
	const configuredTeam = await integrationEnvValue("SLACK_TEAM_ID");
	const teamId =
		(isSlackTeamId(installation?.teamId) ? installation.teamId : null) ||
		(isSlackTeamId(configuredTeam) ? configuredTeam : null);
	const params = new URLSearchParams({
		client_id: clientId,
		user_scope: USER_SCOPES.join(","),
		redirect_uri: slackRedirectUri(options.request),
		state: createSlackState(options.userId, options.next),
	});
	if (teamId) params.set("team", teamId);
	if (!installation?.botAccessToken) {
		params.set("scope", BOT_SCOPES.join(","));
	}
	return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
}

export async function completeSlackOAuth(options: {
	request: Request;
	code: string;
	state: string;
	sessionUserId: string;
}): Promise<{ next: string; teamName: string }> {
	const statePayload = readSlackState(options.state);
	if (!statePayload || statePayload.uid !== options.sessionUserId) {
		throw new Error("state");
	}

	const clientId = await slackClientId();
	const clientSecret = await slackClientSecret();
	if (!clientId || !clientSecret) throw new Error("missing_config");

	const body = new URLSearchParams({
		client_id: clientId,
		client_secret: clientSecret,
		code: options.code,
		redirect_uri: slackRedirectUri(options.request),
	});
	const response = await fetch("https://slack.com/api/oauth.v2.access", {
		method: "POST",
		headers: {
			"Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
		},
		body,
	});
	const payload = (await response.json()) as SlackOAuthResponse;
	if (!response.ok || !payload.ok) {
		console.error(
			"[slack oauth] exchange failed:",
			payload.error ?? response.status,
		);
		throw new Error("exchange_failed");
	}

	const teamId = payload.team?.id?.trim();
	const slackUserId = payload.authed_user?.id?.trim();
	const userToken = payload.authed_user?.access_token?.trim();
	if (!teamId || !slackUserId || !userToken) {
		throw new Error("exchange_failed");
	}

	const existing = await getSlackInstallation();
	const configuredTeam = await integrationEnvValue("SLACK_TEAM_ID");
	const pinnedTeam =
		(isSlackTeamId(configuredTeam) ? configuredTeam : null) ||
		(isSlackTeamId(existing?.teamId) ? existing?.teamId : null);
	if (pinnedTeam && pinnedTeam !== teamId) {
		throw new Error("wrong_workspace");
	}

	const teamName = payload.team?.name?.trim() || existing?.teamName || "Slack";
	const botToken =
		payload.token_type === "bot" ? payload.access_token?.trim() || null : null;
	const now = new Date();

	if (existing) {
		await db
			.update(slackInstallations)
			.set({
				teamId,
				teamName,
				botAccessToken: botToken || existing.botAccessToken,
				disconnected: false,
				updatedAt: now,
			})
			.where(eq(slackInstallations.id, existing.id));
	} else {
		await db.insert(slackInstallations).values({
			teamId,
			teamName,
			botAccessToken: botToken,
			installedBy: options.sessionUserId,
		});
	}

	await db
		.update(users)
		.set({
			slackUserId: null,
			slackAccessToken: null,
			slackTeamId: null,
			updatedAt: now,
		})
		.where(eq(users.slackUserId, slackUserId));

	await db
		.update(users)
		.set({
			slackUserId,
			slackTeamId: teamId,
			slackAccessToken: userToken,
			updatedAt: now,
		})
		.where(eq(users.id, options.sessionUserId));

	return { next: statePayload.next, teamName };
}

export async function getSlackInstallation(): Promise<{
	id: string;
	teamId: string;
	teamName: string | null;
	botAccessToken: string | null;
	disconnected: boolean;
} | null> {
	const [row] = await db
		.select({
			id: slackInstallations.id,
			teamId: slackInstallations.teamId,
			teamName: slackInstallations.teamName,
			botAccessToken: slackInstallations.botAccessToken,
			disconnected: slackInstallations.disconnected,
		})
		.from(slackInstallations)
		.limit(1);
	return row ?? null;
}

export async function setSlackDisconnected(
	disconnected: boolean,
	userId: string,
): Promise<void> {
	const existing = await getSlackInstallation();
	const now = new Date();
	if (existing) {
		await db
			.update(slackInstallations)
			.set({ disconnected, updatedAt: now })
			.where(eq(slackInstallations.id, existing.id));
		return;
	}
	if (!disconnected) return;
	await db.insert(slackInstallations).values({
		teamId: "env",
		disconnected: true,
		installedBy: userId,
	});
}

function isSlackTeamId(value: string | null | undefined): value is string {
	return Boolean(value && /^T[A-Z0-9]+$/i.test(value));
}

export function safeNextPath(value: string | null): string {
	if (!value || !value.startsWith("/") || value.startsWith("//")) {
		return "/integrations?app=slack";
	}
	if (value.includes("://") || value.includes("\\")) {
		return "/integrations?app=slack";
	}
	return value;
}

export function slackResultUrl(
	nextPath: string,
	status: string,
	reason?: string,
): string {
	const url = new URL(safeNextPath(nextPath), "http://puffin.local");
	url.searchParams.set("slack", status);
	if (reason) url.searchParams.set("reason", reason);
	return `${url.pathname}${url.search}`;
}

function createSlackState(userId: string, next: string): string {
	const payload: StatePayload = {
		uid: userId,
		next: safeNextPath(next),
		exp: Date.now() + STATE_TTL_MS,
	};
	const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
	const sig = createHmac("sha256", stateSecret())
		.update(body)
		.digest("base64url");
	return `${body}.${sig}`;
}

function readSlackState(state: string): StatePayload | null {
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
