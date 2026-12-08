import { snapshotResponse, withMetric } from "@/lib/analytics/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SECTIONS: Record<string, string> = {
	kpis: "kpis",
	"ai-automation": "ai-automation",
	csat: "csat",
	"csat-timeseries": "csat-timeseries",
	"support-volume": "support-volume",
	leaderboard: "leaderboard",
	"agent-performance": "agent-performance",
};

export async function GET(
	request: Request,
	context: { params: Promise<{ accountId: string; section: string }> },
) {
	const { accountId, section } = await context.params;
	const metric = SECTIONS[section];
	if (!metric) {
		return Response.json({ error: "Unknown metric." }, { status: 404 });
	}
	return snapshotResponse(accountId, withMetric(request, metric));
}
