import { NextResponse } from "next/server";
import { scanWholesaleCustomers } from "@/lib/wholesale/scan";
import { isErrorResponse, withWholesaleSession } from "@/lib/wholesale/session";
import { loadWholesaleState } from "@/lib/wholesale/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
	try {
		const result = await withWholesaleSession(async () => {
			const counts = await scanWholesaleCustomers();
			return { ...counts, state: await loadWholesaleState() };
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
