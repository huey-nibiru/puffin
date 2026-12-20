import { NextResponse } from "next/server";
import {
	connectInstalledShop,
	shopifyLaunchShop,
} from "@/lib/shopify/install";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Finishes a Shopify return after the merchant confirmed the install once. */
export async function GET(request: Request) {
	const url = new URL(request.url);
	const shop = shopifyLaunchShop(url.searchParams);
	if (!shop) {
		return NextResponse.redirect(new URL("/settings/store", url.origin));
	}
	try {
		await connectInstalledShop(shop);
		return NextResponse.redirect(new URL("/settings/store", url.origin));
	} catch (error) {
		console.error("[shopify/complete]", error);
		const fallback = new URL("/api/shopify/install", url.origin);
		fallback.searchParams.set("shop", shop);
		return NextResponse.redirect(fallback);
	}
}
