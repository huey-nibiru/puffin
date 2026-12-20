import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { deskHandoffPath, signDeskHandoff } from "@/lib/shopify/desk-handoff";
import { readWorkspaceTokenFromCookieHeader } from "@/lib/shop-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Returns a one-time URL that reopens the signed-in desk outside the Shopify frame. */
export async function POST(request: Request) {
	const session = await auth();
	const sessionToken = readWorkspaceTokenFromCookieHeader(
		request.headers.get("cookie"),
	);
	const secret = process.env.AUTH_SECRET?.trim() ?? "";
	if (!session?.user?.id || !sessionToken || !secret) {
		return NextResponse.json({ error: "Sign in to open the desk." }, { status: 401 });
	}
	const token = signDeskHandoff(sessionToken, secret);
	return NextResponse.json({
		url: new URL(deskHandoffPath(token), request.url).toString(),
	});
}
