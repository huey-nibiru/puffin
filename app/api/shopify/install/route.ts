import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { installUrl, isShopDomain } from "@/lib/shopify/install";
import { clearSignedOut } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Starts the Shopify OAuth install for a shop domain. */
export async function GET(request: Request) {
	const url = new URL(request.url);
	const shop = url.searchParams.get("shop")?.trim().toLowerCase() ?? "";
	await clearSignedOut();
	if (!isShopDomain(shop)) {
		return NextResponse.json(
			{ error: "Pass ?shop=your-store.myshopify.com" },
			{ status: 400 },
		);
	}
	const state = createHmac("sha256", process.env.AUTH_SECRET ?? "")
		.update(shop)
		.digest("base64url");
	const redirectUri = `${url.origin}/api/shopify/callback`;
	const response = NextResponse.redirect(installUrl(shop, redirectUri, state));
	response.cookies.set("puffin_shopify_state", `${shop}.${state}`, {
		httpOnly: true,
		sameSite: "lax",
		secure: process.env.NODE_ENV === "production",
		path: "/",
		maxAge: 60 * 10,
	});
	return response;
}
