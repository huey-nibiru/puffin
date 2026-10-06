import { NextResponse } from "next/server";
import { getTicketAlertSnapshot } from "@/app/ticket-queue/queue/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
	const snapshot = await getTicketAlertSnapshot();
	if (!snapshot) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	return NextResponse.json(snapshot);
}
