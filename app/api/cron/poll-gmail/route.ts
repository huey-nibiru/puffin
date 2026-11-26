import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { pollGmailInbox } from "@/lib/gmail/poll-inbox";
import { runTriage } from "@/lib/triage/run-triage";
import { listGmailWorkspaceIds, runWithWorkspace } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
	if (!isAuthorizedCronRequest(request)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	const workspaceIds = await listGmailWorkspaceIds();
	const results = [];
	for (const workspaceId of workspaceIds) {
		try {
			const result = await runWithWorkspace(workspaceId, async () => {
				const poll = await pollGmailInbox();
				const triage = await runTriage();
				return { poll, triage };
			});
			results.push({ workspaceId, ok: true, ...result });
		} catch (error) {
			const message = error instanceof Error ? error.message : "Gmail poll failed";
			console.error("[cron/poll-gmail]", workspaceId, message);
			results.push({ workspaceId, ok: false, error: message });
		}
	}
	const failed = results.some((result) => !result.ok);
	return NextResponse.json(
		{ ok: !failed, workspaces: results },
		{ status: failed ? 500 : 200 },
	);
}
