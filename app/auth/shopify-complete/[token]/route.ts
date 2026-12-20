import { encode } from "next-auth/jwt";
import { NextResponse } from "next/server";
import { signedOutCookieName } from "@/lib/shop-session";
import {
	authSessionCookieName,
	authUsesSecureCookies,
	readGoogleHandoff,
} from "@/lib/shopify/google-handoff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

/** Completes a Google handoff on this app's own origin. */
export async function GET(
	request: Request,
	context: { params: Promise<{ token: string }> },
) {
	const url = new URL(request.url);
	const secret = process.env.AUTH_SECRET?.trim() ?? "";
	const { token } = await context.params;
	const handoff = readGoogleHandoff(token, secret);
	if (!handoff) return NextResponse.redirect(new URL("/login", url.origin));

	const secure = authUsesSecureCookies(request);
	const cookieName = authSessionCookieName(secure);
	const sessionToken = await encode({
		token: {
			email: handoff.email,
			name: handoff.name,
		},
		secret,
		salt: cookieName,
		maxAge: SESSION_MAX_AGE,
	});

	const next = new URL(handoff.next, url.origin);
	const response = NextResponse.redirect(next);
	response.cookies.set(cookieName, sessionToken, {
		httpOnly: true,
		sameSite: "lax",
		secure,
		path: "/",
		maxAge: SESSION_MAX_AGE,
	});
	response.cookies.set(signedOutCookieName(), "", {
		httpOnly: true,
		sameSite: "lax",
		secure,
		path: "/",
		maxAge: 0,
	});
	return response;
}
