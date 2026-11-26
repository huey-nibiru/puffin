import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { completeGmailOAuth, gmailResultUrl } from "@/lib/gmail/oauth";

export async function GET(request: Request) {
	const url = new URL(request.url);
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		return NextResponse.redirect(new URL("/", request.url));
	}

	const oauthError = url.searchParams.get("error");
	if (oauthError) {
		const reason = oauthError === "access_denied" ? "denied" : "exchange_failed";
		return NextResponse.redirect(
			new URL(
				gmailResultUrl("/integrations?app=gmail", "error", reason),
				request.url,
			),
		);
	}

	const code = url.searchParams.get("code");
	const state = url.searchParams.get("state");
	if (!code || !state) {
		return NextResponse.redirect(
			new URL(
				gmailResultUrl("/integrations?app=gmail", "error", "exchange_failed"),
				request.url,
			),
		);
	}

	try {
		const result = await completeGmailOAuth({
			request,
			code,
			state,
			sessionUserId: session.user.id,
		});
		revalidatePath("/integrations");
		revalidatePath("/main");
		return NextResponse.redirect(
			new URL(gmailResultUrl(result.next, "connected"), request.url),
		);
	} catch (error) {
		const reason = error instanceof Error ? error.message : "exchange_failed";
		console.error("[gmail oauth]", reason);
		return NextResponse.redirect(
			new URL(
				gmailResultUrl("/integrations?app=gmail", "error", reason),
				request.url,
			),
		);
	}
}
