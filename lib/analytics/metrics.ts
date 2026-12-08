import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { businessDurationMs } from "./business-hours";
import { eachDay } from "./range";
import type {
	AgentPerformanceRow,
	AnalyticsMessage,
	Compared,
	Conversation,
	CsatRating,
	Dataset,
	Filters,
	KpiKey,
	MetricQuery,
	RankedAgent,
	SeriesPoint,
	Snapshot,
} from "./types";

const MIN_RANK_SAMPLE = 5;

type Period = { from: string; to: string };

function bounds(from: string, to: string, tz: string) {
	const start = fromZonedTime(`${from}T00:00:00`, tz);
	const [year, month, day] = to.split("-").map(Number);
	const next = new Date(Date.UTC(year, month - 1, day));
	next.setUTCDate(next.getUTCDate() + 1);
	const end = fromZonedTime(`${next.toISOString().slice(0, 10)}T00:00:00`, tz);
	return { start: start.getTime(), end: end.getTime() };
}

function inRange(iso: string | null, period: Period, tz: string): boolean {
	if (!iso) return false;
	const time = new Date(iso).getTime();
	if (Number.isNaN(time)) return false;
	const { start, end } = bounds(period.from, period.to, tz);
	return time >= start && time < end;
}

function dayKey(iso: string, tz: string): string {
	return formatInTimeZone(new Date(iso), tz, "yyyy-MM-dd");
}

function median(values: number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2;
	return sorted[mid];
}

function mean(values: number[]): number | null {
	if (values.length === 0) return null;
	return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function elapsed(startIso: string, endIso: string, query: MetricQuery): number | null {
	const start = new Date(startIso);
	const end = new Date(endIso);
	if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
	if (end.getTime() < start.getTime()) return null;
	if (!query.businessHours) return end.getTime() - start.getTime();
	return businessDurationMs(start, end, query.schedule, query.tz, query.holidays);
}

function applyFilters(data: Dataset, query: MetricQuery): Dataset {
	const filters = query.filters;
	const active = Object.values(filters).some((value) => value.length > 0);
	if (!active) return data;
	const { start, end } = bounds(query.from, query.to, query.tz);
	const starsByConversation = new Map<string, number[]>();
	for (const rating of data.ratings) {
		const time = new Date(rating.createdAt).getTime();
		if (time < start || time >= end) continue;
		const list = starsByConversation.get(rating.conversationId) ?? [];
		list.push(rating.rating);
		starsByConversation.set(rating.conversationId, list);
	}
	const conversations = data.conversations.filter((conversation) =>
		matches(conversation, filters, starsByConversation),
	);
	const ids = new Set(conversations.map((conversation) => conversation.id));
	return {
		...data,
		conversations,
		messages: data.messages.filter((message) => ids.has(message.conversationId)),
		ratings: data.ratings.filter((rating) => ids.has(rating.conversationId)),
	};
}

function matches(
	conversation: Conversation,
	filters: Filters,
	stars: Map<string, number[]>,
): boolean {
	if (filters.status.length && !filters.status.includes(conversation.status)) return false;
	if (filters.agent.length && !filters.agent.includes(conversation.assigneeId ?? "")) {
		return false;
	}
	if (filters.inbox.length && !filters.inbox.includes(conversation.inboxId ?? "")) {
		return false;
	}
	if (
		filters.reason.length &&
		!filters.reason.includes(conversation.contactReasonId ?? "")
	) {
		return false;
	}
	if (
		filters.label.length &&
		!conversation.labelIds.some((id) => filters.label.includes(id))
	) {
		return false;
	}
	if (filters.csat.length) {
		const ratings = stars.get(conversation.id) ?? [];
		if (!ratings.some((rating) => filters.csat.includes(rating))) return false;
	}
	return true;
}

function isReply(message: AnalyticsMessage): boolean {
	return (
		message.direction === "outgoing" &&
		!message.isInternalNote &&
		(message.senderType === "agent" || message.senderType === "ai")
	);
}

type PeriodStats = {
	medianFirstResponseMs: number | null;
	firstResponseSeries: SeriesPoint[];
	medianResolutionMs: number | null;
	resolutionSeries: SeriesPoint[];
	messagesPerTicket: number | null;
	messagesPerTicketSeries: SeriesPoint[];
	escalationRate: number | null;
	escalationSeries: SeriesPoint[];
	oneTouchRate: number | null;
	oneTouchSeries: SeriesPoint[];
	aiAutomated: number | null;
	aiSeries: Array<{ date: string; automated: number | null; manual: number | null }>;
	csatAverage: number | null;
	csatPositive: number | null;
	csatCounts: Record<"1" | "2" | "3" | "4" | "5", number>;
	csatTotal: number;
	csatSeries: SeriesPoint[];
	total: number;
	backlog: number;
	closed: number;
	messaged: number;
	agents: AgentPerformanceRow[];
};

function computePeriod(data: Dataset, period: Period, query: MetricQuery): PeriodStats {
	const days = eachDay(period.from, period.to);
	const conversations = data.conversations;
	const created = conversations.filter((conversation) =>
		inRange(conversation.createdAt, period, query.tz),
	);
	const resolved = conversations.filter((conversation) =>
		inRange(conversation.resolvedAt, period, query.tz),
	);
	const firstResponses = conversations.flatMap((conversation) => {
		if (!conversation.firstAgentReplyAt || !conversation.firstCustomerMessageAt) return [];
		if (!inRange(conversation.firstAgentReplyAt, period, query.tz)) return [];
		const value = elapsed(
			conversation.firstCustomerMessageAt,
			conversation.firstAgentReplyAt,
			query,
		);
		return value == null
			? []
			: [{ conversation, value, at: conversation.firstAgentReplyAt }];
	});
	const resolutions = resolved.flatMap((conversation) => {
		if (!conversation.resolvedAt) return [];
		const value = elapsed(conversation.createdAt, conversation.resolvedAt, query);
		return value == null ? [] : [{ conversation, value, at: conversation.resolvedAt }];
	});
	const outgoing = data.messages.filter(
		(message) =>
			message.direction === "outgoing" &&
			!message.isInternalNote &&
			inRange(message.createdAt, period, query.tz),
	);
	const aiHandled = created.filter((conversation) => conversation.handledByAi);
	const escalated = aiHandled.filter((conversation) =>
		inRange(conversation.escalatedToHumanAt, period, query.tz),
	);
	const withReply = resolved.filter(
		(conversation) => conversation.hasAiReply || conversation.hasHumanReply,
	);
	const automated = withReply.filter(
		(conversation) => conversation.hasAiReply && !conversation.hasHumanReply,
	);
	const ratings = data.ratings.filter((rating) =>
		inRange(rating.createdAt, period, query.tz),
	);
	const counts = emptyCounts();
	for (const rating of ratings) {
		const key = String(rating.rating) as keyof typeof counts;
		if (counts[key] != null) counts[key] += 1;
	}
	const positive = counts["4"] + counts["5"];
	const messagedIds = new Set(
		outgoing.map((message) => message.conversationId),
	);

	return {
		medianFirstResponseMs: median(firstResponses.map((row) => row.value)),
		firstResponseSeries: dailyMedian(days, firstResponses, query.tz),
		medianResolutionMs: median(resolutions.map((row) => row.value)),
		resolutionSeries: dailyMedian(days, resolutions, query.tz),
		messagesPerTicket: created.length ? outgoing.length / created.length : null,
		messagesPerTicketSeries: days.map((date) => {
			const made = created.filter(
				(conversation) => dayKey(conversation.createdAt, query.tz) === date,
			).length;
			const sent = outgoing.filter((message) => dayKey(message.createdAt, query.tz) === date)
				.length;
			return { date, value: made ? sent / made : null };
		}),
		escalationRate: aiHandled.length ? escalated.length / aiHandled.length : null,
		escalationSeries: days.map((date) => {
			const handled = aiHandled.filter(
				(conversation) => dayKey(conversation.createdAt, query.tz) === date,
			);
			const handed = handled.filter((conversation) =>
				inRange(conversation.escalatedToHumanAt, period, query.tz),
			);
			return { date, value: handled.length ? handed.length / handled.length : null };
		}),
		oneTouchRate: resolved.length
			? resolved.filter((conversation) => conversation.agentReplyCount === 1).length /
				resolved.length
			: null,
		oneTouchSeries: days.map((date) => {
			const closed = resolved.filter(
				(conversation) =>
					conversation.resolvedAt && dayKey(conversation.resolvedAt, query.tz) === date,
			);
			const one = closed.filter((conversation) => conversation.agentReplyCount === 1);
			return { date, value: closed.length ? one.length / closed.length : null };
		}),
		aiAutomated: withReply.length ? automated.length / withReply.length : null,
		aiSeries: days.map((date) => {
			const closed = withReply.filter(
				(conversation) =>
					conversation.resolvedAt && dayKey(conversation.resolvedAt, query.tz) === date,
			);
			if (!closed.length) return { date, automated: null, manual: null };
			const auto =
				closed.filter((conversation) => conversation.hasAiReply && !conversation.hasHumanReply)
					.length / closed.length;
			return { date, automated: auto, manual: 1 - auto };
		}),
		csatAverage: ratings.length
			? ratings.reduce((sum, rating) => sum + rating.rating, 0) / ratings.length
			: null,
		csatPositive: ratings.length ? positive / ratings.length : null,
		csatCounts: counts,
		csatTotal: ratings.length,
		csatSeries: days.map((date) => {
			const daily = ratings.filter((rating) => dayKey(rating.createdAt, query.tz) === date);
			if (!daily.length) return { date, value: null };
			const high = daily.filter((rating) => rating.rating >= 4).length;
			return { date, value: high / daily.length };
		}),
		total: created.filter((conversation) => !conversation.imported).length,
		backlog: created.filter(
			(conversation) => conversation.status === "open" || conversation.status === "pending",
		).length,
		closed: resolved.length,
		messaged: messagedIds.size,
		agents: agentRows(data, period, query, resolved.length, firstResponses, resolutions),
	};
}

function emptyCounts(): Record<"1" | "2" | "3" | "4" | "5", number> {
	return { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
}

function dailyMedian(
	days: string[],
	rows: { at: string; value: number }[],
	tz: string,
): SeriesPoint[] {
	return days.map((date) => ({
		date,
		value: median(rows.filter((row) => dayKey(row.at, tz) === date).map((row) => row.value)),
	}));
}

function agentRows(
	data: Dataset,
	period: Period,
	query: MetricQuery,
	resolvedTotal: number,
	firstResponses: { conversation: Conversation; value: number; at: string }[],
	resolutions: { conversation: Conversation; value: number; at: string }[],
): AgentPerformanceRow[] {
	const names = new Map<string, string>();
	for (const agent of data.agents ?? []) names.set(agent.id, agent.name);
	for (const conversation of data.conversations) {
		if (conversation.assigneeId && conversation.assigneeName) {
			names.set(conversation.assigneeId, conversation.assigneeName);
		}
	}

	const messagesByConversation = new Map<string, AnalyticsMessage[]>();
	for (const message of data.messages) {
		const list = messagesByConversation.get(message.conversationId) ?? [];
		list.push(message);
		messagesByConversation.set(message.conversationId, list);
	}
	for (const list of messagesByConversation.values()) {
		list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
	}

	const responseSamples = new Map<string, number[]>();
	const sent = new Map<string, number>();
	const replied = new Map<string, Set<string>>();
	for (const [conversationId, list] of messagesByConversation) {
		list.forEach((message, index) => {
			if (!isReply(message) || !message.senderId) return;
			if (!inRange(message.createdAt, period, query.tz)) return;
			sent.set(message.senderId, (sent.get(message.senderId) ?? 0) + 1);
			const threads = replied.get(message.senderId) ?? new Set<string>();
			threads.add(conversationId);
			replied.set(message.senderId, threads);
			const previous = [...list.slice(0, index)]
				.reverse()
				.find((item) => item.senderType === "customer" && !item.isInternalNote);
			if (!previous) return;
			const value = elapsed(previous.createdAt, message.createdAt, query);
			if (value == null) return;
			const samples = responseSamples.get(message.senderId) ?? [];
			samples.push(value);
			responseSamples.set(message.senderId, samples);
		});
	}

	const received = new Map<string, number>();
	for (const message of data.messages) {
		if (message.senderType !== "customer" || message.isInternalNote) continue;
		if (!inRange(message.createdAt, period, query.tz)) continue;
		const conversation = data.conversations.find((item) => item.id === message.conversationId);
		if (!conversation?.assigneeId) continue;
		received.set(conversation.assigneeId, (received.get(conversation.assigneeId) ?? 0) + 1);
	}

	const ratingsByAgent = new Map<string, CsatRating[]>();
	for (const rating of data.ratings) {
		if (!rating.agentId || !inRange(rating.createdAt, period, query.tz)) continue;
		const list = ratingsByAgent.get(rating.agentId) ?? [];
		list.push(rating);
		ratingsByAgent.set(rating.agentId, list);
		if (!names.has(rating.agentId)) names.set(rating.agentId, "Agent");
	}

	const ids = new Set<string>([
		...sent.keys(),
		...received.keys(),
		...ratingsByAgent.keys(),
		...data.conversations
			.filter(
				(conversation) =>
					conversation.assigneeId &&
					(inRange(conversation.resolvedAt, period, query.tz) ||
						inRange(conversation.firstAgentReplyAt, period, query.tz) ||
						inRange(conversation.createdAt, period, query.tz)),
			)
			.map((conversation) => conversation.assigneeId as string),
	]);

	return [...ids].map((id) => {
		const owned = data.conversations.filter((conversation) => conversation.assigneeId === id);
		const closed = owned.filter((conversation) =>
			inRange(conversation.resolvedAt, period, query.tz),
		);
		const ratings = ratingsByAgent.get(id) ?? [];
		const first = firstResponses.filter((row) => row.conversation.assigneeId === id);
		const resolution = resolutions.filter((row) => row.conversation.assigneeId === id);
		return {
			id,
			name: names.get(id) || "Agent",
			resolved: closed.length,
			resolvedPct: resolvedTotal ? closed.length / resolvedTotal : null,
			avgCsat: ratings.length
				? ratings.reduce((sum, rating) => sum + rating.rating, 0) / ratings.length
				: null,
			ticketsReplied: replied.get(id)?.size ?? 0,
			messagesSent: sent.get(id) ?? 0,
			messagesReceived: received.get(id) ?? 0,
			firstResponseMs: median(first.map((row) => row.value)),
			avgResponseMs: mean(responseSamples.get(id) ?? []),
			resolutionMs: median(resolution.map((row) => row.value)),
			oneTouch: closed.filter((conversation) => conversation.agentReplyCount === 1).length,
		};
	});
}

function compared(
	value: number | null,
	previous: number | null,
	lowerIsBetter: boolean,
): Compared {
	let deltaPct: number | null = null;
	if (value != null && previous != null && previous !== 0) {
		deltaPct = ((value - previous) / Math.abs(previous)) * 100;
	}
	return { value, previous, deltaPct, lowerIsBetter };
}

function rank(
	rows: AgentPerformanceRow[],
	sample: (row: AgentPerformanceRow) => number,
	value: (row: AgentPerformanceRow) => number | null,
	direction: "asc" | "desc",
): RankedAgent[] {
	return rows
		.filter((row) => sample(row) >= MIN_RANK_SAMPLE)
		.flatMap((row) => {
			const metric = value(row);
			return metric == null ? [] : [{ id: row.id, name: row.name, value: metric }];
		})
		.sort((a, b) => (direction === "asc" ? a.value - b.value : b.value - a.value))
		.slice(0, 5);
}

export function buildSnapshot(dataset: Dataset, query: MetricQuery): Snapshot {
	const filtered = applyFilters(dataset, query);
	const current = computePeriod(filtered, query, query);
	const previous = query.compare ? computePeriod(filtered, query.compare, query) : null;

	const kpi = (
		key: "medianFirstResponseMs" | "medianResolutionMs" | "messagesPerTicket" | "escalationRate" | "oneTouchRate",
		series: SeriesPoint[],
		lowerIsBetter: boolean,
	) => ({
		...compared(current[key], previous ? previous[key] : null, lowerIsBetter),
		series,
	});

	return {
		range: { from: query.from, to: query.to },
		compare: query.compare,
		kpis: {
			median_first_response: kpi("medianFirstResponseMs", current.firstResponseSeries, true),
			median_resolution: kpi("medianResolutionMs", current.resolutionSeries, true),
			messages_per_ticket: kpi("messagesPerTicket", current.messagesPerTicketSeries, false),
			escalation_rate: kpi("escalationRate", current.escalationSeries, true),
			one_touch: kpi("oneTouchRate", current.oneTouchSeries, false),
		},
		ai: {
			value: current.aiAutomated,
			previous: previous?.aiAutomated ?? null,
			deltaPct: compared(current.aiAutomated, previous?.aiAutomated ?? null, false).deltaPct,
			series: current.aiSeries,
		},
		csat: {
			average: current.csatAverage,
			previousAverage: previous?.csatAverage ?? null,
			deltaPct: compared(current.csatAverage, previous?.csatAverage ?? null, false).deltaPct,
			positivePct: current.csatPositive,
			counts: current.csatCounts,
			total: current.csatTotal,
		},
		csatSeries: { score: current.csatPositive, series: current.csatSeries },
		volume: {
			total: compared(current.total, previous?.total ?? null, false),
			backlog: compared(current.backlog, previous?.backlog ?? null, true),
			closed: compared(current.closed, previous?.closed ?? null, false),
			messaged: compared(current.messaged, previous?.messaged ?? null, false),
		},
		leaderboard: {
			topCsat: rank(
				current.agents,
				(row) => dataRatings(filtered, query, row.id),
				(row) => row.avgCsat,
				"desc",
			),
			fastestResponse: rank(
				current.agents,
				(row) => firstResponsesFor(filtered, query, row.id),
				(row) => row.firstResponseMs,
				"asc",
			),
			bestOneTouch: rank(
				current.agents,
				(row) => row.resolved,
				(row) => (row.resolved ? row.oneTouch / row.resolved : null),
				"desc",
			),
			fastestResolution: rank(
				current.agents,
				(row) => row.resolved,
				(row) => row.resolutionMs,
				"asc",
			),
		},
		agents: current.agents.sort((a, b) => b.resolved - a.resolved || a.name.localeCompare(b.name)),
	};
}

function dataRatings(dataset: Dataset, query: MetricQuery, agentId: string): number {
	return dataset.ratings.filter(
		(rating) => rating.agentId === agentId && inRange(rating.createdAt, query, query.tz),
	).length;
}

function firstResponsesFor(dataset: Dataset, query: MetricQuery, agentId: string): number {
	return dataset.conversations.filter(
		(conversation) =>
			conversation.assigneeId === agentId &&
			conversation.firstAgentReplyAt &&
			conversation.firstCustomerMessageAt &&
			inRange(conversation.firstAgentReplyAt, query, query.tz),
	).length;
}

export function kpiValue(snapshot: Snapshot, key: KpiKey): number | null {
	return snapshot.kpis[key].value;
}
