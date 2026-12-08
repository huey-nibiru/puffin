import { NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_HOME_LAYOUT, parseLayout } from "@/lib/analytics/layout";
import { createDashboard, listDashboards, requireAccount } from "@/lib/analytics/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const share = z.object({
	principalType: z.enum(["user", "team"]),
	principalId: z.string().regex(/^[0-9a-f-]{36}$/i),
});

const createSchema = z.object({
	name: z.string().trim().min(1).max(160),
	description: z.string().trim().max(400).optional(),
	startFrom: z.enum(["home", "blank"]).optional(),
	isDefault: z.boolean().optional(),
	layout: z.unknown().optional(),
	shares: z.array(share).max(50).optional(),
});

export async function GET(
	_request: Request,
	context: { params: Promise<{ accountId: string }> },
) {
	const { accountId } = await context.params;
	const access = await requireAccount(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const dashboards = await listDashboards(accountId, access.session.user.id);
	return NextResponse.json({ dashboards });
}

export async function POST(
	request: Request,
	context: { params: Promise<{ accountId: string }> },
) {
	const { accountId } = await context.params;
	const access = await requireAccount(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const body = createSchema.safeParse(await request.json().catch(() => null));
	if (!body.success) {
		return NextResponse.json({ error: "Name the dashboard before creating it." }, { status: 400 });
	}
	const layout =
		body.data.layout === undefined
			? body.data.startFrom === "blank"
				? []
				: DEFAULT_HOME_LAYOUT
			: parseLayout(body.data.layout);
	if (!layout) return NextResponse.json({ error: "That layout isn't valid." }, { status: 400 });
	const id = await createDashboard({
		accountId,
		ownerId: access.session.user.id,
		name: body.data.name,
		description: body.data.description ?? null,
		layout,
		isDefault: Boolean(body.data.isDefault),
		shares: body.data.shares ?? [],
	});
	return NextResponse.json({ id }, { status: 201 });
}
