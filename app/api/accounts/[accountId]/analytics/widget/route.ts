import { snapshotResponse } from "@/lib/analytics/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
	request: Request,
	context: { params: Promise<{ accountId: string }> },
) {
	const { accountId } = await context.params;
	return snapshotResponse(accountId, request);
}
