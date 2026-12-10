import { NextResponse } from "next/server";
import { requireInboxAdmin } from "@/lib/inboxes/access";
import { listLabels } from "@/lib/inboxes/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
	_request: Request,
	context: { params: Promise<{ accountId: string }> },
) {
	const { accountId } = await context.params;
	const access = await requireInboxAdmin(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	return NextResponse.json({ labels: await listLabels(accountId) });
}
