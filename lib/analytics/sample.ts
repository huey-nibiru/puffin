import { addCalendarDays, inclusiveDays } from "./range";
import { buildSnapshot } from "./metrics";
import { emptyFilters, type Conversation, type Dataset, type MetricQuery, type Snapshot } from "./types";

const AGENTS = [
	{ id: "sample-avery", name: "Avery Chen" },
	{ id: "sample-jordan", name: "Jordan Blake" },
	{ id: "sample-sam", name: "Sam Okonkwo" },
	{ id: "sample-riley", name: "Riley Shah" },
];

const INBOXES = [
	{ id: "sample-email", name: "Email" },
	{ id: "sample-chat", name: "Live chat" },
];

const LABELS = [
	{ id: "sample-vip", name: "VIP" },
	{ id: "sample-urgent", name: "Urgent" },
];

const REASONS = [
	{ id: "sample-shipping", name: "Shipping" },
	{ id: "sample-returns", name: "Returns & exchanges" },
	{ id: "sample-product", name: "Product question" },
	{ id: "sample-order", name: "Order issue" },
	{ id: "sample-billing", name: "Billing & payments" },
	{ id: "sample-subscription", name: "Subscription" },
];

export function sampleFacets() {
	return {
		agents: AGENTS,
		inboxes: INBOXES,
		labels: LABELS,
		reasons: REASONS,
		statuses: [
			{ id: "open", name: "Open" },
			{ id: "pending", name: "Pending" },
			{ id: "snoozed", name: "Snoozed" },
			{ id: "resolved", name: "Resolved" },
		],
	};
}

function mulberry32(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function hash(text: string): number {
	let h = 2166136261;
	for (let i = 0; i < text.length; i += 1) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

export function sampleDataset(query: MetricQuery): Dataset {
	const end = query.compare && query.compare.to > query.to ? query.compare.to : query.to;
	const start =
		query.compare && query.compare.from < query.from ? query.compare.from : query.from;
	const span = Math.max(14, Math.min(120, inclusiveDays(start, end)));
	const origin = addCalendarDays(end, -(span - 1));
	const rand = mulberry32(hash(`${origin}|${end}|sample`));
	const conversations: Conversation[] = [];
	const messages: Dataset["messages"] = [];
	const ratings: Dataset["ratings"] = [];
	const count = 160;

	for (let index = 0; index < count; index += 1) {
		const agent = AGENTS[Math.floor(rand() * AGENTS.length)];
		const day = addCalendarDays(origin, Math.floor(rand() * span));
		const hour = 8 + Math.floor(rand() * 10);
		const created = new Date(`${day}T${String(hour).padStart(2, "0")}:00:00.000Z`);
		const imported = rand() < 0.08;
		const statusRoll = rand();
		const status =
			statusRoll < 0.58 ? "resolved" : statusRoll < 0.78 ? "open" : statusRoll < 0.9 ? "pending" : "snoozed";
		const ai = rand() < 0.42;
		const escalated = ai && rand() < 0.35;
		const replies = status === "resolved" ? (rand() < 0.4 ? 1 : 1 + Math.floor(rand() * 4)) : rand() < 0.45 ? 0 : 1;
		const firstReply = replies
			? new Date(created.getTime() + (15 + rand() * 60 * 18) * 60_000)
			: null;
		const resolvedAt =
			status === "resolved"
				? new Date(created.getTime() + (2 + rand() * 70) * 3_600_000)
				: null;
		const id = `sample-c-${index}`;
		conversations.push({
			id,
			inboxId: INBOXES[index % INBOXES.length].id,
			assigneeId: agent.id,
			assigneeName: agent.name,
			status,
			contactReasonId: REASONS[index % REASONS.length].id,
			labelIds: rand() < 0.3 ? [LABELS[index % LABELS.length].id] : [],
			createdAt: created.toISOString(),
			firstCustomerMessageAt: created.toISOString(),
			firstAgentReplyAt: firstReply?.toISOString() ?? null,
			resolvedAt: resolvedAt?.toISOString() ?? null,
			handledByAi: ai,
			escalatedToHumanAt: escalated && firstReply ? new Date(firstReply.getTime() + 3_600_000).toISOString() : null,
			imported,
			agentReplyCount: replies,
			hasAiReply: ai && replies > 0,
			hasHumanReply: (!ai && replies > 0) || escalated,
		});
		messages.push({
			id: `${id}-in`,
			conversationId: id,
			direction: "incoming",
			senderType: "customer",
			senderId: null,
			isInternalNote: false,
			createdAt: created.toISOString(),
		});
		for (let reply = 0; reply < replies; reply += 1) {
			const at = new Date((firstReply ?? created).getTime() + reply * 20 * 60_000);
			const human = !ai || (escalated && reply > 0);
			messages.push({
				id: `${id}-out-${reply}`,
				conversationId: id,
				direction: "outgoing",
				senderType: human ? "agent" : "ai",
				senderId: human ? agent.id : null,
				isInternalNote: false,
				createdAt: at.toISOString(),
			});
		}
		if (status === "resolved" && resolvedAt && rand() < 0.72) {
			const bias = agent.id === "sample-avery" ? 4.4 : agent.id === "sample-jordan" ? 3.2 : 4;
			const rating = Math.min(5, Math.max(1, Math.round(bias + (rand() - 0.5) * 2)));
			ratings.push({
				id: `${id}-csat`,
				conversationId: id,
				agentId: agent.id,
				rating,
				createdAt: resolvedAt.toISOString(),
			});
		}
	}

	return { conversations, messages, ratings, agents: AGENTS };
}

export function sampleSnapshot(query: MetricQuery): Snapshot {
	return buildSnapshot(sampleDataset({ ...query, filters: emptyFilters() }), query);
}
