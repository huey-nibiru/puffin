import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { importRecentMailbox } from "@/lib/gmail/poll-inbox";
import { completeGmailOAuth, gmailResultUrl } from "@/lib/gmail/oauth";
import { completePlatformGmailSetup } from "@/lib/gmail/platform-setup";
import { runWithWorkspace } from "@/lib/workspace";

export async function GET(request: Request) {
	const platform = await completePlatformGmailSetup(request);
	if (platform) return platform;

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
			workspaceId: session.activeWorkspaceId,
		});
		revalidatePath("/integrations");
		revalidatePath("/settings/inboxes");
		revalidatePath("/main");
		try {
			const imported = await runWithWorkspace(result.workspaceId, () =>
				importRecentMailbox(),
			);
			console.log(
				`[gmail oauth] imported ${imported.ingested} of ${imported.scanned} recent messages (${imported.skipped} skipped)`,
			);
			if (imported.errors.length > 0) {
				console.error("[gmail oauth] import errors", imported.errors.slice(0, 5));
			}
		} catch (error) {
			console.error("[gmail oauth] recent import failed", error);
		}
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
