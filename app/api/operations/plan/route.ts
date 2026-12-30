import { NextResponse } from "next/server";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import { loadOpsState, savePlan } from "@/lib/operations/store";
import type { OpsPlan } from "@/lib/operations/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
	try {
		const body = (await request.json()) as OpsPlan;
		const result = await withOperationsSession(async (_workspaceId, me) => {
			await savePlan({ bottles: body.bottles || {} });
			return loadOpsState(me);
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
