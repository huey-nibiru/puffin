import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { unscopedQuery } from "@/db";
import { ensureAnalyticsSchema } from "@/lib/analytics/ddl";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function ticketForDesk(ticketId: string, workspaceId: string) {
	const [ticket] = await unscopedQuery<{ id: string }>(
		`SELECT id FROM tickets WHERE id = $1 AND workspace_id = $2 LIMIT 1`,
		[ticketId, workspaceId],
	);
	return ticket ?? null;
}

export async function GET(
	_request: Request,
	context: { params: Promise<{ ticketId: string }> },
) {
	const session = await auth();
	const workspaceId = session?.activeWorkspaceId;
	if (!session?.user?.id || !workspaceId) {
		return NextResponse.json({ error: "Sign in required." }, { status: 401 });
	}
	const { ticketId } = await context.params;
	await ensureAnalyticsSchema();
	if (!(await ticketForDesk(ticketId, workspaceId))) {
		return NextResponse.json({ error: "Unknown ticket." }, { status: 404 });
	}
	const [labels, assigned] = await Promise.all([
		unscopedQuery<{ id: string; name: string }>(
			`SELECT id, name FROM labels WHERE account_id = $1 ORDER BY name`,
			[workspaceId],
		),
		unscopedQuery<{ id: string }>(
			`SELECT label_id AS id FROM ticket_labels WHERE ticket_id = $1`,
			[ticketId],
		),
	]);
	return NextResponse.json({
		labels,
		assigned: assigned.map((row) => row.id),
	});
}

export async function POST(
	request: Request,
	context: { params: Promise<{ ticketId: string }> },
) {
	const session = await auth();
	const workspaceId = session?.activeWorkspaceId;
	if (!session?.user?.id || !workspaceId) {
		return NextResponse.json({ error: "Sign in required." }, { status: 401 });
	}
	const { ticketId } = await context.params;
	const body = (await request.json().catch(() => null)) as {
		labelId?: unknown;
		assigned?: unknown;
	} | null;
	const labelId = typeof body?.labelId === "string" ? body.labelId : "";
	const assigned = body?.assigned === true;
	if (!/^[0-9a-f-]{36}$/i.test(labelId)) {
		return NextResponse.json({ error: "Unknown label." }, { status: 400 });
	}
	await ensureAnalyticsSchema();
	if (!(await ticketForDesk(ticketId, workspaceId))) {
		return NextResponse.json({ error: "Unknown ticket." }, { status: 404 });
	}
	const [label] = await unscopedQuery<{ id: string }>(
		`SELECT id FROM labels WHERE id = $1 AND account_id = $2`,
		[labelId, workspaceId],
	);
	if (!label) {
		return NextResponse.json({ error: "Unknown label." }, { status: 404 });
	}
	if (assigned) {
		await unscopedQuery(
			`INSERT INTO ticket_labels (ticket_id, label_id) VALUES ($1, $2)
			 ON CONFLICT DO NOTHING`,
			[ticketId, labelId],
		);
	} else {
		await unscopedQuery(
			`DELETE FROM ticket_labels WHERE ticket_id = $1 AND label_id = $2`,
			[ticketId, labelId],
		);
	}
	return NextResponse.json({ ok: true });
}
