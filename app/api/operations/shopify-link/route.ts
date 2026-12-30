import { NextResponse } from "next/server";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import {
	shopifyAdminUrlForItem,
	shopifyAdminUrlForPo,
} from "@/lib/operations/shopify";
import { loadOpsState } from "@/lib/operations/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	try {
		const url = new URL(request.url);
		const itemId = url.searchParams.get("item")?.trim() ?? "";
		const poId = url.searchParams.get("po")?.trim() ?? "";
		const result = await withOperationsSession(async (_workspaceId, me) => {
			const state = await loadOpsState(me);
			if (itemId) return shopifyAdminUrlForItem(state, itemId);
			if (poId) return shopifyAdminUrlForPo(state, poId);
			throw new Error("Pass an inventory item or purchase order");
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.redirect(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 400 });
	}
}
