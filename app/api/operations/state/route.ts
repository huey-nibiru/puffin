import { NextResponse } from "next/server";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import { ensureDefaultConfig, loadOpsState } from "@/lib/operations/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET() {
	const result = await withOperationsSession(async (_workspaceId, me) => {
		await ensureDefaultConfig();
		return loadOpsState(me);
	});
	if (isErrorResponse(result)) return result;
	return NextResponse.json(result);
}
