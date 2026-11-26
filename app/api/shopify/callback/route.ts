import { NextResponse } from "next/server";
import {
	connectShopFromCode,
	isShopDomain,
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
	if (!expected || decodeURIComponent(expected) !== `${shop}.${state}`) {
		return NextResponse.json({ error: "Shopify install expired" }, { status: 400 });
	}
	try {
		const connected = await connectShopFromCode({ shop, code });
		return NextResponse.redirect(new URL("/main", url.origin));
	} catch (error) {
		console.error("[shopify/callback]", error);
		return NextResponse.json({ error: "Shopify connection failed" }, { status: 502 });
	}
}
