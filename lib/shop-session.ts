import { createHmac, timingSafeEqual } from "node:crypto";

export type SignedWorkspace = {
	workspaceId: string;
	userId: string;
	email: string;
	name: string | null;
	role: "admin" | "agent";
	shop: string | null;
	exp: number;
};

const WORKSPACE_COOKIE = "puffin_workspace";
const SHOP_COOKIE = "puffin_shop";
const SIGNED_OUT_COOKIE = "puffin_signed_out";

function secret(): string {
	const value = process.env.AUTH_SECRET?.trim();
	if (!value) throw new Error("AUTH_SECRET is not set");
	return value;
}

export function signWorkspace(payload: SignedWorkspace): string {
	const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
	const mac = createHmac("sha256", secret()).update(body).digest("base64url");
	return `${body}.${mac}`;
}

export function readSignedWorkspace(token: string | null | undefined): SignedWorkspace | null {
	if (!token) return null;
	const [body, mac] = token.split(".");
	if (!body || !mac) return null;
	const expected = createHmac("sha256", secret()).update(body).digest("base64url");
	const actual = Buffer.from(mac);
	const wanted = Buffer.from(expected);
	if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted)) {
		return null;
	}
	try {
		const payload = JSON.parse(
			Buffer.from(body, "base64url").toString("utf8"),
		) as SignedWorkspace;
		if (!payload.workspaceId || !payload.userId || !payload.exp) return null;
		if (payload.exp * 1000 <= Date.now()) return null;
		if (payload.role !== "admin" && payload.role !== "agent") return null;
		return payload;
	} catch {
		return null;
	}
}

export function workspaceCookieName(): string {
	return WORKSPACE_COOKIE;
}

export function shopCookieName(): string {
	return SHOP_COOKIE;
}

export function signedOutCookieName(): string {
	return SIGNED_OUT_COOKIE;
}

export function hasSignedOutCookie(cookieHeader: string | null): boolean {
	if (!cookieHeader) return false;
	const name = `${SIGNED_OUT_COOKIE}=`;
	return cookieHeader.split(";").some((part) => {
		const trimmed = part.trim();
		return trimmed.startsWith(name) && trimmed.slice(name.length) === "1";
	});
}

export function readWorkspaceTokenFromCookieHeader(
	cookieHeader: string | null,
): string | null {
	if (!cookieHeader) return null;
	const shop = cookieValue(cookieHeader, SHOP_COOKIE);
	const workspace = cookieValue(cookieHeader, WORKSPACE_COOKIE);
	return shop ?? workspace;
}

function cookieValue(header: string, name: string): string | null {
	for (const part of header.split(";")) {
		const [rawName, ...rest] = part.trim().split("=");
		if (rawName !== name) continue;
		return decodeURIComponent(rest.join("="));
	}
	return null;
}
