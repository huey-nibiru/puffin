import { NextResponse } from "next/server";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import { fillSalesPlan } from "@/lib/operations/shopify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
	try {
		const result = await withOperationsSession(async (_workspaceId, me) =>
			fillSalesPlan(me),
		);
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
