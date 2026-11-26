import { NextResponse } from "next/server";
import { disconnectShop, isShopDomain, verifyWebhookHmac } from "@/lib/shopify/install";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Clears the stored token when the merchant uninstalls the app. */
export async function POST(request: Request) {
	const raw = await request.text();
	if (!verifyWebhookHmac(raw, request.headers.get("x-shopify-hmac-sha256"))) {
		return NextResponse.json({ error: "Invalid webhook" }, { status: 401 });
	}
	const topic = request.headers.get("x-shopify-topic");
	const shop = request.headers.get("x-shopify-shop-domain")?.trim().toLowerCase();
	if (topic === "app/uninstalled" && isShopDomain(shop)) {
		await disconnectShop(shop);
	}
	return NextResponse.json({ ok: true });
}
