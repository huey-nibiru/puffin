import { NextResponse } from "next/server";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import {
	deleteSupplier,
	loadOpsState,
	saveSupplier,
} from "@/lib/operations/store";
import type { OpsSupplier } from "@/lib/operations/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
	try {
		const body = (await request.json()) as { id?: string; data?: OpsSupplier };
		if (!body.id || !body.data) {
			return NextResponse.json({ error: "Missing supplier" }, { status: 400 });
		}
		const result = await withOperationsSession(async (_workspaceId, me) => {
			await saveSupplier(body.id as string, body.data as OpsSupplier);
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
			return NextResponse.json({ error: "Missing supplier" }, { status: 400 });
		}
		const result = await withOperationsSession(async (_workspaceId, me) => {
			await deleteSupplier(body.id as string);
			return loadOpsState(me);
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
