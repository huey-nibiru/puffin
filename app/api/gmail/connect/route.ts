import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { gmailAuthorizeUrl, gmailResultUrl } from "@/lib/gmail/oauth";
import { membershipsForUser } from "@/lib/workspace";

export async function GET(request: Request) {
	const session = await auth();
	const next = new URL(request.url).searchParams.get("next");
	if (!session?.hasAccess || !session.user?.id) {
		return NextResponse.redirect(new URL("/", request.url));
	}

	try {
		const memberships = await membershipsForUser(session.user.id);
		const memberIds = new Set(memberships.map((membership) => membership.workspaceId));
		const workspaceId =
			(session.activeWorkspaceId && memberIds.has(session.activeWorkspaceId)
				? session.activeWorkspaceId
				: null) ?? memberships[0]?.workspaceId ?? null;
		const authorizeUrl = gmailAuthorizeUrl({
			request,
			userId: session.user.id,
			next: next ?? "/integrations?app=gmail",
			workspaceId,
		});
		return NextResponse.redirect(authorizeUrl);
	} catch (error) {
		const reason = error instanceof Error ? error.message : "missing_config";
		return NextResponse.redirect(
			new URL(gmailResultUrl(next, "error", reason), request.url),
		);
	}
}
