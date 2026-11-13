import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { syncShopifyFlowAlerts } from "@/lib/gmail/poll-inbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
	if (!isAuthorizedCronRequest(request)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	try {
		const workflows = await syncShopifyFlowAlerts();
		return NextResponse.json({ ok: true, workflows });
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Workflow sync failed";
		console.error("[cron/sync-workflows]", message);
		return NextResponse.json({ ok: false, error: message }, { status: 500 });
	}
}
