import { NextResponse } from "next/server";
import { isErrorResponse, withWholesaleSession } from "@/lib/wholesale/session";
import { saveShipment } from "@/lib/wholesale/store";
import type { WholesaleShipment } from "@/lib/wholesale/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
	const body = (await request.json()) as WholesaleShipment;
	const result = await withWholesaleSession(async () => saveShipment(body));
	if (isErrorResponse(result)) return result;
	return NextResponse.json(result);
}
