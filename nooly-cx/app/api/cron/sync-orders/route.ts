import { NextResponse } from "next/server";
import { syncOrders } from "@/lib/shopify/sync-orders";

// How far back to look on each run. Generous overlap on purpose — the
// upsert is idempotent (keyed on shopify_order_id), so re-syncing an order
// that hasn't changed just refreshes synced_at. Cheaper than missing one
// because a cron run was skipped or ran late.
const LOOKBACK_MINUTES = 30;

export async function GET(request: Request) {
	const authHeader = request.headers.get("authorization");
	if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	const updatedSince = new Date(Date.now() - LOOKBACK_MINUTES * 60 * 1000);

	try {
		const result = await syncOrders({ mode: "incremental", updatedSince });
		return NextResponse.json({ ok: true, ...result });
	} catch (err) {
		console.error("Order sync failed:", err);
		return NextResponse.json(
			{ ok: false, error: err instanceof Error ? err.message : String(err) },
			{ status: 500 },
		);
	}
}