import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import {
	installStateCookie,
	installUrl,
	installUrlForChosenStore,
	isShopDomain,
	safeShopifyNextPath,
	SHOPIFY_NEXT_COOKIE,
} from "@/lib/shopify/install";
import { clearSignedOut } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Starts the Shopify OAuth install for a shop domain. */
export async function GET(request: Request) {
	const url = new URL(request.url);
	const requested = url.searchParams.get("shop")?.trim().toLowerCase() ?? "";
	await clearSignedOut();
	if (requested && !isShopDomain(requested)) {
		return NextResponse.json(
			{ error: "Pass ?shop=your-store.myshopify.com" },
			{ status: 400 },
		);
	}
	const shop = requested || null;
	const next = safeShopifyNextPath(url.searchParams.get("next"));
	const state = randomBytes(16).toString("base64url");
	const redirectUri = `${url.origin}/api/shopify/callback`;
	const target = shop
		? installUrl(shop, { redirectUri, state })
		: installUrlForChosenStore({ redirectUri, state });
	const response = NextResponse.redirect(target);
	const cookie = {
		httpOnly: true,
		sameSite: "lax" as const,
		secure: process.env.NODE_ENV === "production",
		path: "/",
		maxAge: 60 * 30,
	};
	response.cookies.set(
		"puffin_shopify_state",
		installStateCookie(shop, state),
		cookie,
	);
	response.cookies.set(SHOPIFY_NEXT_COOKIE, next, cookie);
	return response;
}
