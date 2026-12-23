import { NextResponse } from "next/server";
import { isErrorResponse, withWholesaleSession } from "@/lib/wholesale/session";
import { loadWholesaleState } from "@/lib/wholesale/store";
import { syncShopifyWholesale } from "@/lib/wholesale/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
	try {
		const result = await withWholesaleSession(async () => {
			const counts = await syncShopifyWholesale();
			const state = await loadWholesaleState();
			return { ...counts, state };
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		const status = message.includes("Connect a Shopify store") ? 400 : 500;
		return NextResponse.json({ error: message }, { status });
	}
}
