import { createHmac, timingSafeEqual } from "node:crypto";
import { readSignedWorkspace } from "@/lib/shop-session";

const HANDOFF_MAX_AGE = 120;

/** Short-lived token that opens the desk in a top-level tab after Shopify frames the app. */
export function signDeskHandoff(sessionToken: string, secret: string): string {
	const payload = {
		sessionToken,
		exp: Math.floor(Date.now() / 1000) + HANDOFF_MAX_AGE,
	};
	const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
	const mac = createHmac("sha256", secret).update(body).digest("base64url");
	return `${body}~${mac}`;
}

export function readDeskHandoff(
	token: string | null | undefined,
	secret: string,
): string | null {
	if (!token || !secret) return null;
	const split = token.lastIndexOf("~");
	if (split <= 0) return null;
	const body = token.slice(0, split);
	const mac = token.slice(split + 1);
	const expected = createHmac("sha256", secret).update(body).digest("base64url");
	const actual = Buffer.from(mac);
	const wanted = Buffer.from(expected);
	if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted)) {
		return null;
	}
	try {
		const payload = JSON.parse(
			Buffer.from(body, "base64url").toString("utf8"),
		) as { sessionToken?: string; exp?: number };
		if (!payload.sessionToken || !payload.exp) return null;
		if (payload.exp * 1000 <= Date.now()) return null;
		if (!readSignedWorkspace(payload.sessionToken)) return null;
		return payload.sessionToken;
	} catch {
		return null;
	}
}

export function deskHandoffPath(token: string): string {
	return `/auth/open-desk?token=${encodeURIComponent(token)}`;
}
