import { NextResponse } from "next/server";
import { searchAddresses } from "@/lib/wholesale/geocode";
import { isErrorResponse, withWholesaleSession } from "@/lib/wholesale/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	const q = new URL(request.url).searchParams.get("q") || "";
	const result = await withWholesaleSession(async () => {
		try {
			return { results: await searchAddresses(q) };
		} catch {
			return NextResponse.json(
				{ error: "Address search is unavailable right now." },
				{ status: 502 },
			);
		}
	});
	if (isErrorResponse(result)) return result;
	if (result instanceof NextResponse) return result;
	return NextResponse.json(result);
}
