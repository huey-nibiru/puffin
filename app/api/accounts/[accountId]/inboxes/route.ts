import { NextResponse } from "next/server";
import { requireInboxAdmin } from "@/lib/inboxes/access";
import { listInboxes } from "@/lib/inboxes/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
	request: Request,
	context: { params: Promise<{ accountId: string }> },
) {
	const { accountId } = await context.params;
	const access = await requireInboxAdmin(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const status = new URL(request.url).searchParams.get("status");
	const data = await listInboxes(accountId);
	const rows =
		status === "connected" || status === "incomplete" || status === "disconnected"
			? data.rows.filter((row) => row.status === status)
			: data.rows;
	return NextResponse.json({ inboxes: rows, counts: data.counts });
}
