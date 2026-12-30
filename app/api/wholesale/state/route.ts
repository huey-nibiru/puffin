import { NextResponse } from "next/server";
import { isErrorResponse, withWholesaleSession } from "@/lib/wholesale/session";
import { loadWholesaleState } from "@/lib/wholesale/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET() {
	const result = await withWholesaleSession(async () =>
		loadWholesaleState(),
	);
	if (isErrorResponse(result)) return result;
	return NextResponse.json(result);
}
