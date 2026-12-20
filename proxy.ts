import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

function stripShopifyFrameParams(url: URL): boolean {
	let changed = false;
	if (url.searchParams.has("host") || url.searchParams.has("embedded")) {
		url.searchParams.delete("host");
		url.searchParams.delete("embedded");
		changed = true;
	}
	const keepShop =
		Boolean(url.searchParams.get("hmac")) ||
		url.pathname.startsWith("/api/shopify/");
	if (url.searchParams.has("shop") && !keepShop) {
		url.searchParams.delete("shop");
		changed = true;
	}
	const callbackUrl = url.searchParams.get("callbackUrl");
	if (callbackUrl) {
		try {
			const next = new URL(callbackUrl, url.origin);
			if (next.origin === url.origin && stripShopifyFrameParams(next)) {
				url.searchParams.set(
					"callbackUrl",
					`${next.pathname}${next.search}${next.hash}`,
				);
				changed = true;
			}
		} catch {
			// Leave a malformed callback URL unchanged.
		}
	}
	return changed;
}

export function proxy(request: NextRequest) {
	// Shopify signs the full query string. Dropping host/shop would invalidate hmac
	// and send the merchant back into the app without finishing the store grant.
	if (request.nextUrl.searchParams.has("hmac")) {
		const requestHeaders = new Headers(request.headers);
		requestHeaders.set("x-puffin-pathname", request.nextUrl.pathname);
		return NextResponse.next({
			request: { headers: requestHeaders },
		});
	}
	const cleaned = request.nextUrl.clone();
	if (stripShopifyFrameParams(cleaned)) {
		return NextResponse.redirect(cleaned);
	}
	const requestHeaders = new Headers(request.headers);
	requestHeaders.set("x-puffin-pathname", request.nextUrl.pathname);
	return NextResponse.next({
		request: { headers: requestHeaders },
	});
}

export const config = {
	matcher: [
		"/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|avif)$).*)",
	],
};
