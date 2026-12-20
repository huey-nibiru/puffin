import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { safeNextPath } from "@/lib/shopify/google-handoff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** After Google, stay on this app. */
export async function GET(request: Request) {
	const url = new URL(request.url);
	const next = safeNextPath(url.searchParams.get("next"));
	const session = await auth();

	if (!session?.user?.email || !session.hasAccess) {
		const login = new URL("/login", url.origin);
		login.searchParams.set("error", "no-access");
		return NextResponse.redirect(login);
	}
	return NextResponse.redirect(new URL(next, url.origin));
}
