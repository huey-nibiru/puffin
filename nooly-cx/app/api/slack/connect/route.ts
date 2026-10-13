import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { slackWorkspaceToken } from "@/lib/slack/config";
import {
	safeNextPath,
	setSlackDisconnected,
	slackAuthorizeUrl,
	slackResultUrl,
} from "@/lib/slack/oauth";

export async function GET(request: Request) {
	const session = await auth();
	const next = safeNextPath(new URL(request.url).searchParams.get("next"));
	if (!session?.hasAccess || !session.user?.id) {
		return NextResponse.redirect(new URL("/", request.url));
	}

	if (await slackWorkspaceToken()) {
		await setSlackDisconnected(false, session.user.id);
		return NextResponse.redirect(
			new URL(slackResultUrl(next, "connected"), request.url),
		);
	}

	try {
		const authorizeUrl = await slackAuthorizeUrl({
			request,
			userId: session.user.id,
			next,
		});
		return NextResponse.redirect(authorizeUrl);
	} catch (error) {
		const reason = error instanceof Error ? error.message : "missing_config";
		return NextResponse.redirect(
			new URL(slackResultUrl(next, "error", reason), request.url),
		);
	}
}
