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

	let poll: Awaited<ReturnType<typeof pollGmailInbox>> | null = null;
	let pollError: string | null = null;
	try {
		poll = await pollGmailInbox();
	} catch (error) {
		pollError =
			error instanceof Error ? error.message : "Gmail poll failed";
		console.error("[cron/poll-gmail]", pollError);
	}

	try {
		const triage = await runTriage();
		if (pollError) {
			return NextResponse.json(
				{ ok: false, error: pollError, triage },
				{ status: 500 },
			);
		}
		return NextResponse.json({ ok: true, poll, triage });
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Gmail triage failed";
		console.error("[cron/poll-gmail]", message);
		return NextResponse.json(
			{ ok: false, error: pollError ?? message, triageError: message },
			{ status: 500 },
		);
	}
}
