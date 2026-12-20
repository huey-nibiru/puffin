import { NextResponse } from "next/server";
import { signIn } from "@/lib/auth";
import { safeNextPath } from "@/lib/shopify/google-handoff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Starts Google sign-in and returns to this app. */
export async function GET(request: Request) {
	const url = new URL(request.url);
	const redirectTo = safeNextPath(url.searchParams.get("callbackUrl"));
	await signIn("google", { redirectTo });
	return NextResponse.redirect(new URL("/login", url.origin));
}
