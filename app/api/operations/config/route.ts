import { NextResponse } from "next/server";
import { mergeConfig } from "@/lib/operations/rules";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import { loadOpsState, saveConfig } from "@/lib/operations/store";
import type { OpsConfig } from "@/lib/operations/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
	try {
		const body = (await request.json()) as Partial<OpsConfig>;
		const result = await withOperationsSession(async (_workspaceId, me) => {
			const current = await loadOpsState(me);
			await saveConfig(mergeConfig({ ...current.cfg, ...body }));
			return loadOpsState(me);
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
