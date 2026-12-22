import { createHmac, timingSafeEqual } from "node:crypto";
import { DEFAULT_DESK_PATH } from "@/lib/desk-path";
import { isShopDomain } from "@/lib/shopify/frame";

const HANDOFF_MAX_AGE = 120;

export type GoogleHandoff = {
	email: string;
	name: string | null;
	shop: string;
	next: string;
	host: string | null;
	exp: number;
};

/** Relative path Auth.js will accept after Google returns. */
export function safeNextPath(value: string | null | undefined): string {
	if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
		return DEFAULT_DESK_PATH;
	}
	if (value.includes("://")) return DEFAULT_DESK_PATH;
	return value;
}

/** Shopify's host param is base64. Anything else is ignored. */
export function shopifyHostParam(value: string | null | undefined): string | null {
	if (!value || !/^[A-Za-z0-9+/=_-]{1,500}$/.test(value)) return null;
	return value;
}

/**
 * Auth.js names the session cookie from AUTH_URL when it is set, and from the
 * request protocol otherwise. The handoff cookie has to use that same name.
 */
export function authUsesSecureCookies(request: Request): boolean {
	const configured = process.env.AUTH_URL?.trim() || process.env.NEXTAUTH_URL?.trim();
	if (configured) return configured.startsWith("https://");
	const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
	if (forwarded) return forwarded === "https";
	return new URL(request.url).protocol === "https:";
}

export function authSessionCookieName(secure: boolean): string {
	return `${secure ? "__Secure-" : ""}authjs.session-token`;
}

export function signGoogleHandoff(
	input: Omit<GoogleHandoff, "exp"> & { exp?: number },
	secret: string,
): string {
	const payload: GoogleHandoff = {
		email: input.email.trim().toLowerCase(),
		name: input.name,
		shop: input.shop.trim().toLowerCase(),
		next: safeNextPath(input.next),
		host: shopifyHostParam(input.host),
		exp: input.exp ?? Math.floor(Date.now() / 1000) + HANDOFF_MAX_AGE,
	};
	const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
	const mac = createHmac("sha256", secret).update(body).digest("base64url");
	// A dot in the path looks like a file extension, and Next will not route it.
	return `${body}~${mac}`;
}

export function readGoogleHandoff(
	token: string | null | undefined,
	secret: string,
): GoogleHandoff | null {
	if (!token || !secret) return null;
	const split = token.lastIndexOf("~");
	if (split <= 0) return null;
	const body = token.slice(0, split);
	const mac = token.slice(split + 1);
	const expected = createHmac("sha256", secret).update(body).digest("base64url");
	const actual = Buffer.from(mac);
	const wanted = Buffer.from(expected);
	if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted)) return null;
	try {
		const payload = JSON.parse(
			Buffer.from(body, "base64url").toString("utf8"),
		) as GoogleHandoff;
		if (!payload.email || !payload.email.includes("@")) return null;
		if (!isShopDomain(payload.shop)) return null;
		if (!payload.exp || payload.exp * 1000 <= Date.now()) return null;
		payload.next = safeNextPath(payload.next);
		payload.host = shopifyHostParam(payload.host);
		payload.email = payload.email.trim().toLowerCase();
		return payload;
	} catch {
		return null;
	}
}
