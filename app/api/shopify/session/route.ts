import { NextResponse } from "next/server";
import { connectShopFromIdToken } from "@/lib/shopify/install";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** App Bridge sends a session token. We exchange it and open that store. */
export async function POST(request: Request) {
	const idToken = request.headers
		.get("authorization")
		?.replace(/^Bearer\s+/i, "")
		.trim();
	try {
		const connected = await connectShopFromIdToken(idToken ?? "");
		return NextResponse.json({ ok: true, slug: connected.slug });
	} catch (error) {
		const message = error instanceof Error ? error.message : "";
		if (message.includes("Only an administrator can add an agent email")) {
			return NextResponse.json({ error: message }, { status: 403 });
		}
		if (message === "invalid_id_token" || message.includes("400")) {
			return NextResponse.json(
				{ error: "Invalid session" },
				{
					status: 401,
					headers: { "X-Shopify-Retry-Invalid-Session-Request": "1" },
				},
			);
		}
		console.error("[shopify/session]", error);
		return NextResponse.json({ error: "Shopify connection failed" }, { status: 502 });
	}
}
