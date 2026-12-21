import { NextResponse } from "next/server";
import { requireInboxAdmin } from "@/lib/inboxes/access";
import { listLabels } from "@/lib/inboxes/service";
import { unscopedQuery } from "@/db";
import { ensureAnalyticsSchema } from "@/lib/analytics/ddl";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
	_request: Request,
	context: { params: Promise<{ accountId: string; labelId: string }> },
) {
	const { accountId, labelId } = await context.params;
	const access = await requireInboxAdmin(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	if (!/^[0-9a-f-]{36}$/i.test(labelId)) {
		return NextResponse.json({ error: "Unknown label." }, { status: 400 });
	}
	await ensureAnalyticsSchema();
	await unscopedQuery(`DELETE FROM labels WHERE id = $1 AND account_id = $2`, [
		labelId,
		accountId,
	]);
	return NextResponse.json({ labels: await listLabels(accountId) });
}
