import { NextResponse } from "next/server";
import { requireInboxAdmin } from "@/lib/inboxes/access";
import { listLabels } from "@/lib/inboxes/service";
import { unscopedQuery } from "@/db";
import { ensureAnalyticsSchema } from "@/lib/analytics/ddl";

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

export async function POST(
	request: Request,
	context: { params: Promise<{ accountId: string }> },
) {
	const { accountId } = await context.params;
	const access = await requireInboxAdmin(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
	const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) : "";
	if (!name) {
		return NextResponse.json({ error: "Enter a label name." }, { status: 400 });
	}
	await ensureAnalyticsSchema();
	try {
		const [row] = await unscopedQuery<{ id: string; name: string }>(
			`INSERT INTO labels (account_id, name) VALUES ($1, $2)
			 RETURNING id, name`,
			[accountId, name],
		);
		return NextResponse.json({ label: row, labels: await listLabels(accountId) });
	} catch {
		return NextResponse.json({ error: "That label already exists." }, { status: 409 });
	}
}
