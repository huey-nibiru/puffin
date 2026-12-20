import { NextResponse } from "next/server";
import { connectShopFromIdToken } from "@/lib/shopify/install";
import { deskHandoffPath, signDeskHandoff } from "@/lib/shopify/desk-handoff";
import { shopCookieName, workspaceCookieName } from "@/lib/shop-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** App Bridge sends an ID token. We exchange it and open that store. */
export async function POST(request: Request) {
	const idToken = request.headers
		.get("authorization")
		?.replace(/^Bearer\s+/i, "")
		.trim();
	try {
		const connected = await connectShopFromIdToken(idToken ?? "");
		const secret = process.env.AUTH_SECRET?.trim() ?? "";
		const leaveUrl = secret
			? new URL(
					deskHandoffPath(signDeskHandoff(connected.sessionToken, secret)),
					request.url,
				).toString()
			: null;
		const response = NextResponse.json({
			ok: true,
			slug: connected.slug,
			url: leaveUrl,
		});
		appendPartitionedSessionCookies(response, connected.sessionToken);
		return response;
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
		return NextResponse.json({ error: sessionError(error) }, { status: 502 });
	}
}

const SESSION_MAX_AGE = 60 * 60 * 12;

/** Chrome only keeps this cookie inside the admin iframe when it is partitioned. */
function appendPartitionedSessionCookies(response: NextResponse, sessionToken: string) {
	if (process.env.NODE_ENV !== "production") return;
	const value = sessionToken;
	for (const name of [shopCookieName(), workspaceCookieName()]) {
		response.headers.append(
			"set-cookie",
			`${name}=${value}; Path=/; Max-Age=${SESSION_MAX_AGE}; HttpOnly; Secure; SameSite=None; Partitioned`,
		);
	}
}

function sessionError(error: unknown): string {
	const message = error instanceof Error ? error.message : "";
	if (message.includes("access_token") || message.includes("shpss_")) {
		return "Shopify connection failed";
	}
	if (message.startsWith("Shopify token request failed")) {
		return "Shopify rejected the session token";
	}
	if (message === "missing_config" || message.includes("is not set")) {
		return "The hosted app is missing its Shopify secret";
	}
	if (message.length > 0 && message.length < 180) return message;
	return "Shopify connection failed";
}
