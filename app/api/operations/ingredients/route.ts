import { NextResponse } from "next/server";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import {
	deleteIngredient,
	loadOpsState,
	saveIngredient,
} from "@/lib/operations/store";
import type { OpsIngredient } from "@/lib/operations/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
	try {
		const body = (await request.json()) as {
			id?: string;
			data?: OpsIngredient;
		};
		if (!body.id || !body.data) {
			return NextResponse.json({ error: "Missing item" }, { status: 400 });
		}
		const result = await withOperationsSession(async (_workspaceId, me) => {
			await saveIngredient(body.id as string, body.data as OpsIngredient);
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
			return NextResponse.json({ error: "Missing item" }, { status: 400 });
		}
		const result = await withOperationsSession(async (_workspaceId, me) => {
			await deleteIngredient(body.id as string);
			return loadOpsState(me);
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
