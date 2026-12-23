import { NextResponse } from "next/server";
import { mergeShopifyCsv } from "@/lib/wholesale/csv";
import { isErrorResponse, withWholesaleSession } from "@/lib/wholesale/session";
import { loadWholesaleState, saveCustomer } from "@/lib/wholesale/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
	const text = await request.text();
	if (!text.trim()) {
		return NextResponse.json({ error: "CSV is empty" }, { status: 400 });
	}
	const result = await withWholesaleSession(async () => {
		const state = await loadWholesaleState();
		const merged = mergeShopifyCsv(text, state.customers);
		for (const customer of merged) {
			await saveCustomer(customer);
		}
		return { imported: merged.length, state: await loadWholesaleState() };
	});
	if (isErrorResponse(result)) return result;
	return NextResponse.json(result);
}
