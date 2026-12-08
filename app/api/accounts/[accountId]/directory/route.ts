import { NextResponse } from "next/server";
import { requireAccount, searchDirectory } from "@/lib/analytics/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
	request: Request,
	context: { params: Promise<{ accountId: string }> },
) {
	const { accountId } = await context.params;
	const access = await requireAccount(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const q = new URL(request.url).searchParams.get("q")?.slice(0, 80) ?? "";
	const people = await searchDirectory(accountId, q);
	return NextResponse.json({ people });
}
