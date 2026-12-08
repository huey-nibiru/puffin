import type { WeeklySchedule } from "./business-hours";

export type ConversationStatus = "open" | "pending" | "snoozed" | "resolved";

export type Filters = {
	status: ConversationStatus[];
	agent: string[];
	inbox: string[];
	label: string[];
	csat: number[];
	reason: string[];
};

export type MetricQuery = {
	from: string;
	to: string;
	tz: string;
	businessHours: boolean;
	schedule: WeeklySchedule;
	holidays: string[];
	filters: Filters;
	compare: { from: string; to: string } | null;
};

export type Conversation = {
	id: string;
	inboxId: string | null;
	assigneeId: string | null;
	assigneeName: string | null;
	status: ConversationStatus;
	contactReasonId: string | null;
	labelIds: string[];
	createdAt: string;
	firstCustomerMessageAt: string | null;
	firstAgentReplyAt: string | null;
	resolvedAt: string | null;
	handledByAi: boolean;
	escalatedToHumanAt: string | null;
	imported: boolean;
	agentReplyCount: number;
	hasAiReply: boolean;
	hasHumanReply: boolean;
};

export type AnalyticsMessage = {
	id: string;
	conversationId: string;
	direction: "incoming" | "outgoing";
	senderType: "customer" | "agent" | "ai" | "system";
	senderId: string | null;
	isInternalNote: boolean;
	createdAt: string;
};

export type CsatRating = {
	id: string;
	conversationId: string;
	agentId: string | null;
	rating: number;
	createdAt: string;
};

export type Dataset = {
	conversations: Conversation[];
	messages: AnalyticsMessage[];
	ratings: CsatRating[];
	agents?: { id: string; name: string }[];
};

export type SeriesPoint = { date: string; value: number | null };

export type Compared = {
	value: number | null;
	previous: number | null;
	deltaPct: number | null;
	lowerIsBetter: boolean;
};

export type KpiKey =
	| "median_first_response"
	| "median_resolution"
	| "messages_per_ticket"
	| "escalation_rate"
	| "one_touch";

export type RankedAgent = { id: string; name: string; value: number };

export type AgentPerformanceRow = {
	id: string;
	name: string;
	resolved: number;
	resolvedPct: number | null;
	avgCsat: number | null;
	ticketsReplied: number;
	messagesSent: number;
	messagesReceived: number;
	firstResponseMs: number | null;
	avgResponseMs: number | null;
	resolutionMs: number | null;
	oneTouch: number;
};

export type Snapshot = {
	range: { from: string; to: string };
	compare: { from: string; to: string } | null;
	kpis: Record<KpiKey, Compared & { series: SeriesPoint[] }>;
	ai: {
		value: number | null;
		previous: number | null;
		deltaPct: number | null;
		series: Array<{ date: string; automated: number | null; manual: number | null }>;
	};
	csat: {
		average: number | null;
		previousAverage: number | null;
		deltaPct: number | null;
		positivePct: number | null;
		counts: Record<"1" | "2" | "3" | "4" | "5", number>;
		total: number;
	};
	csatSeries: { score: number | null; series: SeriesPoint[] };
	volume: {
		total: Compared;
		backlog: Compared;
		closed: Compared;
		messaged: Compared;
	};
	leaderboard: {
		topCsat: RankedAgent[];
		fastestResponse: RankedAgent[];
		bestOneTouch: RankedAgent[];
		fastestResolution: RankedAgent[];
	};
	agents: AgentPerformanceRow[];
};

export function emptyFilters(): Filters {
	return { status: [], agent: [], inbox: [], label: [], csat: [], reason: [] };
}
