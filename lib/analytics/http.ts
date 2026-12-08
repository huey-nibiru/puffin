import { NextResponse } from "next/server";
import { metricByKey } from "./registry";
import { parseAnalyticsParams } from "./params";
import { getSnapshot, requireAccount } from "./service";

const SECTIONS = new Set([
	"kpis",
	"ai-automation",
	"csat-timeseries",
	"support-volume",
	"leaderboard",
	"agent-performance",
]);

const QUERY_KEYS = [
	"from",
	"to",
	"compare",
	"compareFrom",
	"compareTo",
	"businessHours",
	"status",
	"agent",
	"inbox",
	"label",
	"csat",
	"reason",
	"metric",
] as const;

export function analyticsInput(request: Request): Record<string, string | undefined> {
	const url = new URL(request.url);
	const input: Record<string, string | undefined> = {};
	for (const key of QUERY_KEYS) {
		const value = url.searchParams.get(key);
		if (value != null) input[key] = value;
	}
	return input;
}

export function knownMetric(metric: string | undefined): boolean {
	return Boolean(metric && (metricByKey(metric) || SECTIONS.has(metric)));
}

export async function snapshotResponse(accountId: string, request: Request) {
	const access = await requireAccount(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const input = analyticsInput(request);
	if (!knownMetric(input.metric)) {
		return NextResponse.json({ error: "Unknown metric." }, { status: 400 });
	}
	const parsed = parseAnalyticsParams(input);
	if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
	try {
		const snapshot = await getSnapshot(accountId, parsed.data);
		return NextResponse.json(
			{ metric: input.metric, snapshot },
			{ headers: { "Cache-Control": "private, max-age=60" } },
		);
	} catch (error) {
		console.error(error);
		return NextResponse.json({ error: "Couldn't load analytics." }, { status: 500 });
	}
}

export function withMetric(request: Request, metric: string) {
	const url = new URL(request.url);
	url.searchParams.set("metric", metric);
	return new Request(url);
}
