import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { pollGmailInbox } from "@/lib/gmail/poll-inbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
	if (!isAuthorizedCronRequest(request)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	try {
		const result = await pollGmailInbox();
		return NextResponse.json({
			ok: true,
			...result,
		});
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Gmail poll failed";
		console.error("[cron/poll-gmail]", message);
		return NextResponse.json({ ok: false, error: message }, { status: 500 });
	}
}
