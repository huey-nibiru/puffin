import { NextResponse } from "next/server";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import { loadOpsState, saveLedger } from "@/lib/operations/store";
import type { OpsLedger } from "@/lib/operations/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
	try {
		const body = (await request.json()) as { id?: string; data?: OpsLedger };
		if (!body.id || !body.data) {
			return NextResponse.json({ error: "Missing ledger row" }, { status: 400 });
		}
		const result = await withOperationsSession(async (_workspaceId, me) => {
			await saveLedger(body.id as string, body.data as OpsLedger);
			return loadOpsState(me);
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
