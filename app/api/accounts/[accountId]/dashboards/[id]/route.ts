import { NextResponse } from "next/server";
import { z } from "zod";
import { parseLayout } from "@/lib/analytics/layout";
import {
	deleteDashboard,
	listDashboards,
	requireAccount,
	updateDashboard,
} from "@/lib/analytics/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const share = z.object({
	principalType: z.enum(["user", "team"]),
	principalId: z.string().regex(/^[0-9a-f-]{36}$/i),
});

const patchSchema = z.object({
	name: z.string().trim().min(1).max(160).optional(),
	description: z.string().trim().max(400).nullable().optional(),
	layout: z.unknown().optional(),
	shares: z.array(share).max(50).optional(),
});

export async function GET(
	_request: Request,
	context: { params: Promise<{ accountId: string; id: string }> },
) {
	const { accountId, id } = await context.params;
	const access = await requireAccount(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const dashboards = await listDashboards(accountId, access.session.user.id);
	const dashboard = dashboards.find((item) => item.id === id);
	if (!dashboard) return NextResponse.json({ error: "Dashboard not found." }, { status: 404 });
	return NextResponse.json({ dashboard });
}

export async function PATCH(
	request: Request,
	context: { params: Promise<{ accountId: string; id: string }> },
) {
	const { accountId, id } = await context.params;
	const access = await requireAccount(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const body = patchSchema.safeParse(await request.json().catch(() => null));
	if (!body.success) return NextResponse.json({ error: "Check the dashboard details." }, { status: 400 });
	const layout = body.data.layout === undefined ? undefined : parseLayout(body.data.layout);
	if (body.data.layout !== undefined && !layout) {
		return NextResponse.json({ error: "That layout isn't valid." }, { status: 400 });
	}
	const saved = await updateDashboard({
		accountId,
		userId: access.session.user.id,
		id,
		name: body.data.name,
		description: body.data.description,
		layout: layout ?? undefined,
		shares: body.data.shares,
	});
	if (!saved) return NextResponse.json({ error: "Dashboard not found." }, { status: 404 });
	return NextResponse.json({ ok: true });
}

export async function DELETE(
	_request: Request,
	context: { params: Promise<{ accountId: string; id: string }> },
) {
	const { accountId, id } = await context.params;
	const access = await requireAccount(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const removed = await deleteDashboard(accountId, access.session.user.id, id);
	if (!removed) return NextResponse.json({ error: "Dashboard not found." }, { status: 404 });
	return NextResponse.json({ ok: true });
}
