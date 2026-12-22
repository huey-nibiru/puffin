import { NextResponse } from "next/server";
import { readDeskHandoff } from "@/lib/shopify/desk-handoff";
import {
	readSignedWorkspace,
	shopCookieName,
	signedOutCookieName,
	workspaceCookieName,
} from "@/lib/shop-session";
import { DEFAULT_DESK_PATH } from "@/lib/desk-path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SESSION_MAX_AGE = 60 * 60 * 12;

/** Top-level landing after Shopify frames the app. Sets a first-party session, then opens the desk. */
export async function GET(request: Request) {
	const url = new URL(request.url);
	const secret = process.env.AUTH_SECRET?.trim() ?? "";
	const sessionToken = readDeskHandoff(url.searchParams.get("token"), secret);
	const signed = readSignedWorkspace(sessionToken);
	if (!sessionToken || !signed) {
		return NextResponse.redirect(new URL("/login", url.origin));
	}

	const secure = url.protocol === "https:";
	const response = NextResponse.redirect(new URL(DEFAULT_DESK_PATH, url.origin));
	const cookie = {
		httpOnly: true,
		sameSite: "lax" as const,
		secure,
		path: "/",
		maxAge: SESSION_MAX_AGE,
	};
	response.cookies.set(workspaceCookieName(), sessionToken, cookie);
	if (signed.shop) response.cookies.set(shopCookieName(), sessionToken, cookie);
	response.cookies.set(signedOutCookieName(), "", { ...cookie, maxAge: 0 });
	return response;
}
