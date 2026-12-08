import { fromZonedTime } from "date-fns-tz";
import { describe, expect, it } from "vitest";
import { DEFAULT_SCHEDULE } from "./business-hours";
import { buildSnapshot } from "./metrics";
import { emptyFilters, type Conversation, type Dataset, type MetricQuery } from "./types";

const tz = "America/New_York";

function query(overrides: Partial<MetricQuery> = {}): MetricQuery {
	return {
		from: "2026-12-01",
		to: "2026-12-07",
		tz,
		businessHours: false,
		schedule: DEFAULT_SCHEDULE,
		holidays: [],
		filters: emptyFilters(),
		compare: null,
		...overrides,
	};
}

function conversation(overrides: Partial<Conversation> = {}): Conversation {
	return {
		id: "c1",
		inboxId: null,
		assigneeId: "a1",
		assigneeName: "Avery",
		status: "resolved",
		contactReasonId: null,
		labelIds: [],
		createdAt: "2026-12-02T15:00:00.000Z",
		firstCustomerMessageAt: "2026-12-02T15:00:00.000Z",
		firstAgentReplyAt: "2026-12-02T16:00:00.000Z",
		resolvedAt: "2026-12-02T18:00:00.000Z",
		handledByAi: false,
		escalatedToHumanAt: null,
		imported: false,
		agentReplyCount: 1,
		hasAiReply: false,
		hasHumanReply: true,
		...overrides,
	};
}

describe("helpdesk metrics", () => {
	it("returns empty rates and zero volume when there are no conversations", () => {
		const snapshot = buildSnapshot({ conversations: [], messages: [], ratings: [] }, query());
		expect(snapshot.kpis.median_first_response.value).toBeNull();
		expect(snapshot.kpis.escalation_rate.value).toBeNull();
		expect(snapshot.kpis.one_touch.value).toBeNull();
		expect(snapshot.ai.value).toBeNull();
		expect(snapshot.csat.average).toBeNull();
		expect(snapshot.volume.total.value).toBe(0);
		expect(snapshot.leaderboard.topCsat).toEqual([]);
		expect(snapshot.agents).toEqual([]);
	});

	it("measures an all-AI queue, including one escalation", () => {
		const conversations = [0, 1, 2, 3].map((index) =>
			conversation({
				id: `ai-${index}`,
				handledByAi: true,
				hasAiReply: true,
				hasHumanReply: index === 0,
				escalatedToHumanAt: index === 0 ? "2026-12-03T16:00:00.000Z" : null,
				agentReplyCount: 1,
				assigneeId: "ai",
				assigneeName: "AI",
			}),
		);
		const snapshot = buildSnapshot({ conversations, messages: [], ratings: [] }, query());
		expect(snapshot.kpis.escalation_rate.value).toBe(0.25);
		expect(snapshot.ai.value).toBe(0.75);
		expect(snapshot.kpis.one_touch.value).toBe(1);
	});

	it("excludes imported conversations from total volume but still counts their messages", () => {
		const dataset: Dataset = {
			conversations: [
				conversation({ id: "imp-1", imported: true, status: "open", resolvedAt: null }),
				conversation({ id: "imp-2", imported: true, status: "pending", resolvedAt: null }),
			],
			messages: [
				{
					id: "m1",
					conversationId: "imp-1",
					direction: "outgoing",
					senderType: "agent",
					senderId: "a1",
					isInternalNote: false,
					createdAt: "2026-12-02T16:00:00.000Z",
				},
			],
			ratings: [],
		};
		const snapshot = buildSnapshot(dataset, query());
		expect(snapshot.volume.total.value).toBe(0);
		expect(snapshot.volume.backlog.value).toBe(2);
		expect(snapshot.kpis.messages_per_ticket.value).toBe(0.5);
	});

	it("uses the interpolated median and comparison delta", () => {
		const conversations = [
			conversation({
				id: "slow",
				firstCustomerMessageAt: "2026-12-02T15:00:00.000Z",
				firstAgentReplyAt: "2026-12-02T15:30:00.000Z",
			}),
			conversation({
				id: "fast",
				firstCustomerMessageAt: "2026-12-03T15:00:00.000Z",
				firstAgentReplyAt: "2026-12-03T15:10:00.000Z",
			}),
			conversation({
				id: "older",
				createdAt: "2026-11-20T15:00:00.000Z",
				firstCustomerMessageAt: "2026-11-20T15:00:00.000Z",
				firstAgentReplyAt: "2026-11-20T15:40:00.000Z",
				resolvedAt: "2026-11-20T18:00:00.000Z",
			}),
		];
		const snapshot = buildSnapshot(
			{ conversations, messages: [], ratings: [] },
			query({ compare: { from: "2026-11-18", to: "2026-11-24" } }),
		);
		expect(snapshot.kpis.median_first_response.value).toBe(20 * 60 * 1000);
		expect(snapshot.kpis.median_first_response.previous).toBe(40 * 60 * 1000);
		expect(snapshot.kpis.median_first_response.deltaPct).toBe(-50);
	});

	it("counts resolution time inside business hours", () => {
		const created = fromZonedTime("2026-12-04T16:00:00", tz);
		const resolved = fromZonedTime("2026-12-07T10:00:00", tz);
		const snapshot = buildSnapshot(
			{
				conversations: [
					conversation({
						createdAt: created.toISOString(),
						resolvedAt: resolved.toISOString(),
						firstAgentReplyAt: null,
						firstCustomerMessageAt: created.toISOString(),
					}),
				],
				messages: [],
				ratings: [],
			},
			query({ businessHours: true }),
		);
		expect(snapshot.kpis.median_resolution.value).toBe(2 * 60 * 60 * 1000);
	});

	it("keeps an agent off the leaderboard until they have five samples", () => {
		const ratings = Array.from({ length: 5 }, (_, index) => ({
			id: `r-${index}`,
			conversationId: `c-${index}`,
			agentId: "a1",
			rating: 5,
			createdAt: "2026-12-02T18:00:00.000Z",
		}));
		const conversations = ratings.map((rating, index) =>
			conversation({
				id: rating.conversationId,
				assigneeId: index === 4 ? "a2" : "a1",
				assigneeName: index === 4 ? "Jordan" : "Avery",
			}),
		);
		const snapshot = buildSnapshot({ conversations, messages: [], ratings }, query());
		expect(snapshot.leaderboard.topCsat.map((row) => row.id)).toEqual(["a1"]);
	});
});
