import { NextResponse } from "next/server";
import {
	connectShopFromCode,
	installStateMatches,
	isShopDomain,
	SHOPIFY_NEXT_COOKIE,
	shopifyNextFromCookie,
	verifyShopifyHmac,
} from "@/lib/shopify/install";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Shopify redirects here after the merchant approves the app. */
export async function GET(request: Request) {
	const url = new URL(request.url);
	const shop = url.searchParams.get("shop")?.trim().toLowerCase() ?? "";
	const code = url.searchParams.get("code")?.trim() ?? "";
	const state = url.searchParams.get("state") ?? "";
	if (!isShopDomain(shop) || !code || !verifyShopifyHmac(url.searchParams)) {
		return NextResponse.json({ error: "Invalid Shopify callback" }, { status: 400 });
	}
	const cookie = request.headers.get("cookie") ?? "";
	const expected = cookie
		.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith("puffin_shopify_state="))
		?.slice("puffin_shopify_state=".length);
	if (!expected || !installStateMatches(expected, shop, state)) {
		return NextResponse.json({ error: "Shopify install expired" }, { status: 400 });
	}
	try {
		await connectShopFromCode({ shop, code });
		const next = shopifyNextFromCookie(request.headers.get("cookie"));
		const response = NextResponse.redirect(new URL(next, url.origin));
		response.cookies.set("puffin_shopify_state", "", { path: "/", maxAge: 0 });
		response.cookies.set(SHOPIFY_NEXT_COOKIE, "", { path: "/", maxAge: 0 });
		return response;
	} catch (error) {
		console.error("[shopify/callback]", error);
		return NextResponse.json({ error: "Shopify connection failed" }, { status: 502 });
	}
}
