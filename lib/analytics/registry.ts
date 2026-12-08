import type { Snapshot } from "./types";

export type MetricUnit = "duration" | "count" | "number" | "percent" | "rating";

export type MetricDefinition = {
	key: string;
	label: string;
	tooltip: string;
	unit: MetricUnit;
	lowerIsBetter: boolean;
	supportsTimeseries: boolean;
};

export const METRICS: MetricDefinition[] = [
	{
		key: "median_first_response",
		label: "Median first response time",
		tooltip:
			"Median time from a customer's first message to the first agent reply in the selected period.",
		unit: "duration",
		lowerIsBetter: true,
		supportsTimeseries: true,
	},
	{
		key: "median_resolution",
		label: "Median resolution time",
		tooltip:
			"Median time from a conversation's creation to when it was resolved in the selected period.",
		unit: "duration",
		lowerIsBetter: true,
		supportsTimeseries: true,
	},
	{
		key: "messages_per_ticket",
		label: "Messages per ticket",
		tooltip:
			"Outgoing messages sent in the selected period divided by conversations created in it.",
		unit: "number",
		lowerIsBetter: false,
		supportsTimeseries: true,
	},
	{
		key: "escalation_rate",
		label: "Escalation rate",
		tooltip:
			"Share of conversations handled by the AI agent in the selected period that were handed over to a human.",
		unit: "percent",
		lowerIsBetter: true,
		supportsTimeseries: true,
	},
	{
		key: "one_touch",
		label: "One-touch resolution",
		tooltip:
			"Share of conversations resolved in the selected period that were closed with a single reply.",
		unit: "percent",
		lowerIsBetter: false,
		supportsTimeseries: true,
	},
	{
		key: "ai_automated",
		label: "AI automated interactions",
		tooltip:
			"Share of conversations resolved in the selected period that the AI agent handled without a human reply. Manual means a person replied. Conversations resolved without any reply aren't counted.",
		unit: "percent",
		lowerIsBetter: false,
		supportsTimeseries: true,
	},
	{
		key: "csat",
		label: "CSAT score",
		tooltip:
			"Ratings received in the selected period, split by stars. The center shows the average rating and the share of 4 and 5 star ratings.",
		unit: "rating",
		lowerIsBetter: false,
		supportsTimeseries: false,
	},
	{
		key: "csat_positive",
		label: "CSAT over time",
		tooltip:
			"Share of 4 and 5 star ratings among ratings received each day in the selected period. The number is the score for the whole period.",
		unit: "percent",
		lowerIsBetter: false,
		supportsTimeseries: true,
	},
	{
		key: "total_conversations",
		label: "Total conversations",
		tooltip:
			"All conversations created in the selected period. Excludes conversations imported from another system.",
		unit: "count",
		lowerIsBetter: false,
		supportsTimeseries: false,
	},
	{
		key: "backlog",
		label: "Backlog",
		tooltip: "Conversations created in the selected period that are still open or pending.",
		unit: "count",
		lowerIsBetter: true,
		supportsTimeseries: false,
	},
	{
		key: "closed",
		label: "Closed",
		tooltip: "Conversations resolved during the selected period, counted by when they were resolved.",
		unit: "count",
		lowerIsBetter: false,
		supportsTimeseries: false,
	},
	{
		key: "unique_messaged",
		label: "Unique conversations messaged",
		tooltip:
			"Conversations that got at least one reply in the selected period. Internal notes aren't counted.",
		unit: "count",
		lowerIsBetter: false,
		supportsTimeseries: false,
	},
];

const BY_KEY = new Map(METRICS.map((metric) => [metric.key, metric]));

export function metricByKey(key: string): MetricDefinition | undefined {
	return BY_KEY.get(key);
}

export function metricSeries(snapshot: Snapshot, key: string) {
	const metric = metricByKey(key);
	if (!metric) return null;
	switch (key) {
		case "median_first_response":
			return { ...snapshot.kpis.median_first_response, unit: metric.unit, label: metric.label };
		case "median_resolution":
			return { ...snapshot.kpis.median_resolution, unit: metric.unit, label: metric.label };
		case "messages_per_ticket":
			return { ...snapshot.kpis.messages_per_ticket, unit: metric.unit, label: metric.label };
		case "escalation_rate":
			return { ...snapshot.kpis.escalation_rate, unit: metric.unit, label: metric.label };
		case "one_touch":
			return { ...snapshot.kpis.one_touch, unit: metric.unit, label: metric.label };
		case "ai_automated":
			return {
				value: snapshot.ai.value,
				previous: snapshot.ai.previous,
				deltaPct: snapshot.ai.deltaPct,
				lowerIsBetter: false,
				series: snapshot.ai.series.map((point) => ({ date: point.date, value: point.automated })),
				unit: metric.unit,
				label: metric.label,
			};
		case "csat":
			return {
				value: snapshot.csat.average,
				previous: snapshot.csat.previousAverage,
				deltaPct: snapshot.csat.deltaPct,
				lowerIsBetter: false,
				series: snapshot.csatSeries.series,
				unit: metric.unit,
				label: metric.label,
			};
		case "csat_positive":
			return {
				value: snapshot.csat.positivePct,
				previous: null,
				deltaPct: null,
				lowerIsBetter: false,
				series: snapshot.csatSeries.series,
				unit: metric.unit,
				label: metric.label,
			};
		case "total_conversations":
			return { ...snapshot.volume.total, series: [], unit: metric.unit, label: metric.label };
		case "backlog":
			return { ...snapshot.volume.backlog, series: [], unit: metric.unit, label: metric.label };
		case "closed":
			return { ...snapshot.volume.closed, series: [], unit: metric.unit, label: metric.label };
		case "unique_messaged":
			return { ...snapshot.volume.messaged, series: [], unit: metric.unit, label: metric.label };
		default:
			return null;
	}
}
