import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { pollGmailInbox } from "@/lib/gmail/poll-inbox";
import { runTriage } from "@/lib/triage/run-triage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
	if (!isAuthorizedCronRequest(request)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	try {
		const poll = await pollGmailInbox();
		const triage = await runTriage();
		return NextResponse.json({
			ok: true,
			poll,
			triage,
		});
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Gmail poll or triage failed";
		console.error("[cron/poll-gmail]", message);
		return NextResponse.json({ ok: false, error: message }, { status: 500 });
	}
}
