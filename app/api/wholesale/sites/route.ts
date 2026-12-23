import { NextResponse } from "next/server";
import { isErrorResponse, withWholesaleSession } from "@/lib/wholesale/session";
import { saveSite } from "@/lib/wholesale/store";
import type { WholesaleSite } from "@/lib/wholesale/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
	const body = (await request.json()) as WholesaleSite;
	if (!body.name?.trim()) {
		return NextResponse.json({ error: "Name is required" }, { status: 400 });
	}
	const result = await withWholesaleSession(async () => saveSite(body));
	if (isErrorResponse(result)) return result;
	return NextResponse.json(result);
}
