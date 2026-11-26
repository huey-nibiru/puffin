import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { gmailAuthorizeUrl, gmailResultUrl } from "@/lib/gmail/oauth";

export async function GET(request: Request) {
	const session = await auth();
	const next = new URL(request.url).searchParams.get("next");
	if (!session?.hasAccess || !session.user?.id) {
		return NextResponse.redirect(new URL("/", request.url));
	}

	try {
		const authorizeUrl = gmailAuthorizeUrl({
			request,
			userId: session.user.id,
			next: next ?? "/integrations?app=gmail",
		});
		return NextResponse.redirect(authorizeUrl);
	} catch (error) {
		const reason = error instanceof Error ? error.message : "missing_config";
		return NextResponse.redirect(
			new URL(gmailResultUrl(next, "error", reason), request.url),
		);
	}
}
