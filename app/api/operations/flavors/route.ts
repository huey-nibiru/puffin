import { NextResponse } from "next/server";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import { deleteFlavor, loadOpsState, saveFlavor } from "@/lib/operations/store";
import type { OpsFlavor } from "@/lib/operations/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
	try {
		const body = (await request.json()) as { id?: string; data?: OpsFlavor };
		if (!body.id || !body.data) {
			return NextResponse.json({ error: "Missing product" }, { status: 400 });
		}
		const result = await withOperationsSession(async (_workspaceId, me) => {
			await saveFlavor(body.id as string, body.data as OpsFlavor);
			return loadOpsState(me);
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}

export async function DELETE(request: Request) {
	try {
		const body = (await request.json()) as { id?: string };
		if (!body.id) {
			return NextResponse.json({ error: "Missing product" }, { status: 400 });
		}
		const result = await withOperationsSession(async (_workspaceId, me) => {
			await deleteFlavor(body.id as string);
			return loadOpsState(me);
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
