import { fromZonedTime } from "date-fns-tz";
import { unscopedQuery } from "@/db";
import { auth } from "@/lib/auth";
import { membershipsForUser } from "@/lib/workspace";
import {
	DEFAULT_SCHEDULE,
	normalizeHolidays,
	normalizeSchedule,
	type WeeklySchedule,
} from "./business-hours";
import { ensureAnalyticsSchema } from "./ddl";
import { DEFAULT_HOME_LAYOUT, parseLayout, type DashboardWidget } from "./layout";
import { buildSnapshot } from "./metrics";
import { addCalendarDays } from "./range";
import { toMetricQuery, type AnalyticsParams } from "./params";
import type { DeskData, Facets } from "./desk-types";
import { buildChecklist, type OnboardingItem } from "./onboarding";
import type {
	AnalyticsMessage,
	Conversation,
	ConversationStatus,
	CsatRating,
	Dataset,
	MetricQuery,
	Snapshot,
} from "./types";

export type { DeskData, Facets } from "./desk-types";

const STATUSES: Facets["statuses"] = [
	{ id: "open", name: "Open" },
	{ id: "pending", name: "Pending" },
	{ id: "snoozed", name: "Snoozed" },
	{ id: "resolved", name: "Resolved" },
];

type CacheEntry = { expires: number; snapshot: Snapshot };
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<Snapshot>>();

function iso(value: unknown): string | null {
	if (!value) return null;
	const date = value instanceof Date ? value : new Date(String(value));
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function asStatus(value: string): ConversationStatus {
	if (value === "pending" || value === "snoozed" || value === "resolved") return value;
	if (value === "closed") return "resolved";
	return "open";
}

export async function requireAccount(accountId: string) {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		return { ok: false as const, status: 401, error: "Sign in required." };
	}
	if (!/^[0-9a-f-]{36}$/i.test(accountId)) {
		return { ok: false as const, status: 400, error: "Unknown account." };
	}
	const memberships = await membershipsForUser(session.user.id);
	const membership = memberships.find((item) => item.workspaceId === accountId);
	if (!membership) {
		return { ok: false as const, status: 403, error: "You don't have access to this account." };
	}
	return { ok: true as const, session, membership, memberships };
}

export async function loadBusinessHours(accountId: string): Promise<{
	timezone: string;
	schedule: WeeklySchedule;
	holidays: string[];
}> {
	await ensureAnalyticsSchema();
	const rows = await unscopedQuery<{
		timezone: string;
		schedule: unknown;
		holidays: unknown;
	}>(
		`SELECT timezone, schedule, holidays FROM business_hours WHERE account_id = $1`,
		[accountId],
	);
	const row = rows[0];
	const timezone = row?.timezone && isZone(row.timezone) ? row.timezone : "America/New_York";
	return {
		timezone,
		schedule: normalizeSchedule(row?.schedule ?? DEFAULT_SCHEDULE),
		holidays: normalizeHolidays(row?.holidays),
	};
}

function isZone(tz: string): boolean {
	try {
		Intl.DateTimeFormat("en-US", { timeZone: tz });
		return true;
	} catch {
		return false;
	}
}

export async function loadFacets(accountId: string): Promise<Facets> {
	await ensureAnalyticsSchema();
	const [agents, inboxes, labels, reasons] = await Promise.all([
		unscopedQuery<{ id: string; name: string }>(
			`SELECT u.id, COALESCE(NULLIF(u.name, ''), u.email) AS name
			 FROM memberships m
			 JOIN users u ON u.id = m.user_id
			 WHERE m.workspace_id = $1 AND m.status IN ('active', 'invited')
			 ORDER BY name`,
			[accountId],
		),
		unscopedQuery<{ id: string; name: string }>(
			`SELECT id, name FROM inboxes WHERE account_id = $1 ORDER BY name`,
			[accountId],
		),
		unscopedQuery<{ id: string; name: string }>(
			`SELECT id, name FROM labels WHERE account_id = $1 ORDER BY name`,
			[accountId],
		),
		unscopedQuery<{ id: string; name: string }>(
			`SELECT id, name FROM contact_reasons WHERE account_id = $1 ORDER BY position, name`,
			[accountId],
		),
	]);
	const ticketReasons = [
		{ id: "damaged_item", name: "Damaged item" },
		{ id: "refund_request", name: "Refund request" },
		{ id: "wismo", name: "Where is my order" },
		{ id: "missing_item", name: "Missing item" },
		{ id: "general_inquiry", name: "General inquiry" },
		{ id: "other", name: "Other" },
	];
	return {
		agents,
		inboxes,
		labels,
		reasons: reasons.length ? reasons : ticketReasons,
		statuses: STATUSES,
	};
}

function windowFor(query: MetricQuery) {
	const from = query.compare && query.compare.from < query.from ? query.compare.from : query.from;
	const to = query.compare && query.compare.to > query.to ? query.compare.to : query.to;
	const start = fromZonedTime(`${from}T00:00:00`, query.tz);
	const end = fromZonedTime(`${addCalendarDays(to, 1)}T00:00:00`, query.tz);
	return { start, end };
}

export async function loadDataset(accountId: string, query: MetricQuery): Promise<Dataset> {
	await ensureAnalyticsSchema();
	const { start, end } = windowFor(query);
	return loadTickets(accountId, start, end);
}

async function loadTickets(accountId: string, start: Date, end: Date): Promise<Dataset> {
	await ensureAnalyticsSchema();
	const tickets = await unscopedQuery<{
		id: string;
		assignee_id: string | null;
		assignee_name: string | null;
		status: string;
		category: string | null;
		created_at: Date;
		opened_at: Date;
		resolved_at: Date | null;
	}>(
		`SELECT t.id, t.assigned_to AS assignee_id, COALESCE(NULLIF(u.name, ''), u.email) AS assignee_name,
		        t.status, t.category::text AS category, t.created_at, t.opened_at, t.resolved_at
		 FROM tickets t
		 LEFT JOIN users u ON u.id = t.assigned_to
		 WHERE t.workspace_id = $1
		   AND t.status NOT IN ('spam', 'trash')
		   AND (
		     (t.created_at >= $2 AND t.created_at < $3)
		     OR (t.resolved_at >= $2 AND t.resolved_at < $3)
		     OR (t.opened_at >= $2 AND t.opened_at < $3)
		   )`,
		[accountId, start, end],
	);
	const ids = tickets.map((ticket) => ticket.id);
	const replies = ids.length
		? await unscopedQuery<{
				id: string;
				ticket_id: string;
				drafted_by: string;
				approved_by: string | null;
				sent_at: Date | null;
				created_at: Date;
			}>(
				`SELECT id, ticket_id, drafted_by, approved_by, sent_at, created_at
				 FROM replies
				 WHERE ticket_id = ANY($1::uuid[]) AND status = 'sent'`,
				[ids],
			)
		: [];
	const byTicket = new Map<string, typeof replies>();
	for (const reply of replies) {
		const list = byTicket.get(reply.ticket_id) ?? [];
		list.push(reply);
		byTicket.set(reply.ticket_id, list);
	}
	const labelRows = ids.length
		? await unscopedQuery<{ ticket_id: string; label_id: string }>(
				`SELECT ticket_id, label_id FROM ticket_labels WHERE ticket_id = ANY($1::uuid[])`,
				[ids],
			).catch(() => [])
		: [];
	const labelsByTicket = new Map<string, string[]>();
	for (const row of labelRows) {
		const list = labelsByTicket.get(row.ticket_id) ?? [];
		list.push(row.label_id);
		labelsByTicket.set(row.ticket_id, list);
	}
	const conversations: Conversation[] = [];
	const messages: AnalyticsMessage[] = [];
	for (const ticket of tickets) {
		const sent = (byTicket.get(ticket.id) ?? []).sort((a, b) => {
			const left = (a.sent_at ?? a.created_at).getTime();
			const right = (b.sent_at ?? b.created_at).getTime();
			return left - right;
		});
		const human = sent.filter((reply) => reply.drafted_by === "user" || reply.approved_by);
		const ai = sent.filter((reply) => reply.drafted_by !== "user" && !reply.approved_by);
		const first = sent[0];
		conversations.push({
			id: ticket.id,
			inboxId: null,
			assigneeId: ticket.assignee_id,
			assigneeName: ticket.assignee_name,
			status: asStatus(ticket.status),
			contactReasonId: ticket.category,
			labelIds: labelsByTicket.get(ticket.id) ?? [],
			createdAt: iso(ticket.created_at) ?? new Date(0).toISOString(),
			firstCustomerMessageAt: iso(ticket.opened_at),
			firstAgentReplyAt: first ? iso(first.sent_at ?? first.created_at) : null,
			resolvedAt: iso(ticket.resolved_at),
			handledByAi: ai.length > 0,
			escalatedToHumanAt:
				ai.length && human.length ? iso(human[0].sent_at ?? human[0].created_at) : null,
			imported: false,
			agentReplyCount: sent.length,
			hasAiReply: ai.length > 0,
			hasHumanReply: human.length > 0,
		});
		messages.push({
			id: `${ticket.id}-customer`,
			conversationId: ticket.id,
			direction: "incoming",
			senderType: "customer",
			senderId: null,
			isInternalNote: false,
			createdAt: iso(ticket.opened_at) ?? new Date(0).toISOString(),
		});
		for (const reply of sent) {
			const isHuman = reply.drafted_by === "user" || Boolean(reply.approved_by);
			messages.push({
				id: reply.id,
				conversationId: ticket.id,
				direction: "outgoing",
				senderType: isHuman ? "agent" : "ai",
				senderId: isHuman ? reply.approved_by ?? ticket.assignee_id : null,
				isInternalNote: false,
				createdAt: iso(reply.sent_at ?? reply.created_at) ?? new Date(0).toISOString(),
			});
		}
	}
	const agents = await unscopedQuery<{ id: string; name: string }>(
		`SELECT u.id, COALESCE(NULLIF(u.name, ''), u.email) AS name
		 FROM memberships m JOIN users u ON u.id = m.user_id
		 WHERE m.workspace_id = $1 AND m.status IN ('active', 'invited')`,
		[accountId],
	);
	const ratings: CsatRating[] = [];
	return { conversations, messages, ratings, agents };
}

export async function getSnapshot(accountId: string, params: AnalyticsParams): Promise<Snapshot> {
	const hours = await loadBusinessHours(accountId);
	const query = toMetricQuery(params, hours.timezone, hours.schedule, hours.holidays);
	const key = JSON.stringify({ accountId, query });
	const hit = cache.get(key);
	if (hit && hit.expires > Date.now()) return hit.snapshot;
	const pending = inflight.get(key);
	if (pending) return pending;
	const promise = (async () => {
		const dataset = await loadDataset(accountId, query);
		const snapshot = buildSnapshot(dataset, query);
		cache.set(key, { expires: Date.now() + 60_000, snapshot });
		return snapshot;
	})().finally(() => {
		inflight.delete(key);
	});
	inflight.set(key, promise);
	return promise;
}

export type DashboardRecord = {
	id: string;
	name: string;
	description: string | null;
	isDefault: boolean;
	layout: DashboardWidget[];
	access: "restricted";
	ownerId: string;
	shares: { principalType: "user" | "team"; principalId: string }[];
};

export async function listDashboards(accountId: string, userId: string): Promise<DashboardRecord[]> {
	await ensureAnalyticsSchema();
	const rows = await unscopedQuery<{
		id: string;
		name: string;
		description: string | null;
		is_default: boolean;
		layout: unknown;
		access: string;
		owner_id: string;
		shares: { principalType: "user" | "team"; principalId: string }[] | null;
	}>(
		`SELECT d.id, d.name, d.description, d.is_default, d.layout, d.access, d.owner_id,
		        COALESCE((
		          SELECT json_agg(json_build_object('principalType', s.principal_type, 'principalId', s.principal_id))
		          FROM dashboard_shares s WHERE s.dashboard_id = d.id
		        ), '[]'::json) AS shares
		 FROM dashboards d
		 WHERE d.account_id = $1
		   AND (
		     d.is_default
		     OR d.owner_id = $2
		     OR EXISTS (
		       SELECT 1 FROM dashboard_shares s
		       WHERE s.dashboard_id = d.id AND s.principal_type = 'user' AND s.principal_id = $2
		     )
		     OR EXISTS (
		       SELECT 1 FROM dashboard_shares s
		       JOIN team_members tm ON tm.team_id = s.principal_id AND tm.user_id = $2
		       WHERE s.dashboard_id = d.id AND s.principal_type = 'team'
		     )
		   )
		 ORDER BY d.is_default DESC, d.updated_at DESC`,
		[accountId, userId],
	);
	return rows.map((row) => ({
		id: row.id,
		name: row.name,
		description: row.description,
		isDefault: row.is_default,
		layout: parseLayout(row.layout) ?? DEFAULT_HOME_LAYOUT,
		access: "restricted",
		ownerId: row.owner_id,
		shares: Array.isArray(row.shares) ? row.shares : [],
	}));
}

export async function createDashboard(input: {
	accountId: string;
	ownerId: string;
	name: string;
	description: string | null;
	layout: DashboardWidget[];
	isDefault: boolean;
	shares: { principalType: "user" | "team"; principalId: string }[];
}): Promise<string> {
	await ensureAnalyticsSchema();
	if (input.isDefault) {
		await unscopedQuery(
			`UPDATE dashboards SET is_default = false WHERE account_id = $1 AND is_default = true`,
			[input.accountId],
		);
	}
	const rows = await unscopedQuery<{ id: string }>(
		`INSERT INTO dashboards (account_id, owner_id, name, description, is_default, layout, access)
		 VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'restricted')
		 RETURNING id`,
		[
			input.accountId,
			input.ownerId,
			input.name,
			input.description,
			input.isDefault,
			JSON.stringify(input.layout),
		],
	);
	const id = rows[0]?.id;
	if (!id) throw new Error("Dashboard was not created.");
	await replaceShares(input.accountId, id, input.shares);
	return id;
}

export async function updateDashboard(input: {
	accountId: string;
	userId: string;
	id: string;
	name?: string;
	description?: string | null;
	layout?: DashboardWidget[];
	shares?: { principalType: "user" | "team"; principalId: string }[];
}): Promise<boolean> {
	await ensureAnalyticsSchema();
	const owned = await unscopedQuery<{ id: string }>(
		`SELECT id FROM dashboards WHERE id = $1 AND account_id = $2 AND owner_id = $3`,
		[input.id, input.accountId, input.userId],
	);
	if (!owned[0]) return false;
	await unscopedQuery(
		`UPDATE dashboards
		 SET name = COALESCE($4, name),
		     description = COALESCE($5, description),
		     layout = COALESCE($6::jsonb, layout),
		     updated_at = now()
		 WHERE id = $1 AND account_id = $2 AND owner_id = $3`,
		[
			input.id,
			input.accountId,
			input.userId,
			input.name ?? null,
			input.description === undefined ? null : input.description,
			input.layout ? JSON.stringify(input.layout) : null,
		],
	);
	if (input.shares) await replaceShares(input.accountId, input.id, input.shares);
	return true;
}

async function replaceShares(
	accountId: string,
	dashboardId: string,
	shares: { principalType: "user" | "team"; principalId: string }[],
) {
	const valid: { principalType: "user" | "team"; principalId: string }[] = [];
	for (const share of shares) {
		if (share.principalType === "user") {
			const rows = await unscopedQuery(
				`SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2 AND status IN ('active', 'invited')`,
				[accountId, share.principalId],
			);
			if (rows.length) valid.push(share);
		} else if (share.principalType === "team") {
			const rows = await unscopedQuery(
				`SELECT 1 FROM teams WHERE account_id = $1 AND id = $2`,
				[accountId, share.principalId],
			);
			if (rows.length) valid.push(share);
		}
	}
	await unscopedQuery(`DELETE FROM dashboard_shares WHERE dashboard_id = $1`, [dashboardId]);
	for (const share of valid) {
		await unscopedQuery(
			`INSERT INTO dashboard_shares (dashboard_id, principal_type, principal_id)
			 VALUES ($1, $2, $3)
			 ON CONFLICT DO NOTHING`,
			[dashboardId, share.principalType, share.principalId],
		);
	}
}

export async function deleteDashboard(accountId: string, userId: string, id: string): Promise<boolean> {
	await ensureAnalyticsSchema();
	const rows = await unscopedQuery<{ id: string }>(
		`DELETE FROM dashboards WHERE id = $1 AND account_id = $2 AND owner_id = $3 AND is_default = false RETURNING id`,
		[id, accountId, userId],
	);
	return Boolean(rows[0]);
}

export async function loadOnboarding(accountId: string): Promise<{
	done: number;
	total: number;
	tasks: OnboardingItem[];
}> {
	await ensureAnalyticsSchema();
	const [account] = await unscopedQuery<{
		shopify_shop_domain: string | null;
		gmail_connected: boolean;
		playbook: string | null;
		has_catalog: boolean;
		members: number;
		inboxes: number;
	}>(
		`SELECT w.shopify_shop_domain,
		        w.gmail_connected,
		        w.playbook,
		        (w.catalog IS NOT NULL) AS has_catalog,
		        (SELECT count(*)::int FROM memberships m WHERE m.workspace_id = w.id AND m.status IN ('active', 'invited')) AS members,
		        (SELECT count(*)::int FROM inboxes i WHERE i.account_id = w.id) AS inboxes
		 FROM workspaces w WHERE w.id = $1`,
		[accountId],
	);
	const completed = await unscopedQuery<{ task_key: string }>(
		`SELECT task_key FROM onboarding_tasks WHERE account_id = $1 AND completed_at IS NOT NULL`,
		[accountId],
	);
	const tasks = buildChecklist({
		shopifyConnected: Boolean(account?.shopify_shop_domain?.trim()),
		gmailConnected: Boolean(account?.gmail_connected),
		inboxCount: account?.inboxes ?? 0,
		memberCount: account?.members ?? 0,
		hasCatalog: Boolean(account?.has_catalog),
		playbookLength: account?.playbook?.length ?? 0,
		completedKeys: completed.map((row) => row.task_key),
	});
	return { done: tasks.filter((task) => task.done).length, total: tasks.length, tasks };
}

export async function setOnboardingTask(
	accountId: string,
	taskKey: string,
	completed: boolean,
): Promise<void> {
	await ensureAnalyticsSchema();
	await unscopedQuery(
		`INSERT INTO onboarding_tasks (account_id, task_key, completed_at)
		 VALUES ($1, $2, CASE WHEN $3 THEN now() ELSE NULL END)
		 ON CONFLICT (account_id, task_key)
		 DO UPDATE SET completed_at = CASE WHEN $3 THEN now() ELSE NULL END`,
		[accountId, taskKey, completed],
	);
}

export async function searchDirectory(accountId: string, q: string) {
	await ensureAnalyticsSchema();
	const term = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
	return unscopedQuery<{ id: string; name: string; email: string; kind: "user" | "team" }>(
		`SELECT u.id, COALESCE(NULLIF(u.name, ''), u.email) AS name, u.email, 'user' AS kind
		 FROM memberships m
		 JOIN users u ON u.id = m.user_id
		 WHERE m.workspace_id = $1 AND m.status IN ('active', 'invited')
		   AND ($2 = '' OR u.name ILIKE $3 ESCAPE '\\' OR u.email ILIKE $3 ESCAPE '\\')
		 UNION ALL
		 SELECT t.id, t.name, '' AS email, 'team' AS kind
		 FROM teams t
		 WHERE t.account_id = $1 AND ($2 = '' OR t.name ILIKE $3 ESCAPE '\\')
		 ORDER BY name
		 LIMIT 20`,
		[accountId, q.trim(), term],
	);
}

export async function usagePercent(accountId: string): Promise<number> {
	await ensureAnalyticsSchema();
	const tickets = await unscopedQuery<{ count: number }>(
		`SELECT count(*)::int AS count FROM tickets
		 WHERE workspace_id = $1 AND created_at >= date_trunc('month', now())
		   AND status NOT IN ('spam', 'trash')`,
		[accountId],
	);
	return Math.min(100, tickets[0]?.count ?? 0);
}

function browseDesk(session: {
	user?: { name?: string | null; email?: string | null };
}): DeskData {
	const email = session.user?.email ?? "";
	const name = session.user?.name || email || "Signed in";
	return {
		accountId: "",
		accountName: name,
		workspaces: [],
		user: { name, email, role: "Account" },
		timezone: "America/New_York",
		schedule: DEFAULT_SCHEDULE,
		holidays: [],
		facets: {
			agents: [],
			inboxes: [],
			labels: [],
			reasons: [],
			statuses: STATUSES,
		},
		onboarding: { done: 0, total: 8 },
		tasks: buildChecklist({
			shopifyConnected: false,
			gmailConnected: false,
			inboxCount: 0,
			memberCount: 0,
			hasCatalog: false,
			playbookLength: 0,
			completedKeys: [],
		}),
		usagePct: 0,
		gmailMailbox: null,
		mailInboxes: [],
	};
}

export async function loadDesk(accountId?: string): Promise<DeskData | null> {
	const session = await auth();
	if (!session?.user?.id) return null;
	const id = accountId ?? session.activeWorkspaceId;
	if (!id) return browseDesk(session);
	const access = await requireAccount(id);
	if (!access.ok) return null;
	const [hours, facets, onboarding, usagePct, mailbox, mailInboxes] = await Promise.all([
		loadBusinessHours(id),
		loadFacets(id),
		loadOnboarding(id),
		usagePercent(id),
		unscopedQuery<{ gmail_mailbox: string | null; gmail_connected: boolean }>(
			`SELECT gmail_mailbox, gmail_connected FROM workspaces WHERE id = $1`,
			[id],
		),
		loadMailInboxes(id),
	]);
	const connected = mailbox[0];
	const gmailMailbox =
		connected?.gmail_connected && connected.gmail_mailbox ? connected.gmail_mailbox : null;
	const sidebarInboxes = mailInboxes.slice();
	if (
		gmailMailbox &&
		!sidebarInboxes.some((item) => item.label.toLowerCase() === gmailMailbox.toLowerCase())
	) {
		sidebarInboxes.unshift({ id: "gmail", label: gmailMailbox });
	}
	return {
		accountId: id,
		accountName: access.membership.name,
		workspaces: access.memberships.map((item) => ({
			id: item.workspaceId,
			name: item.name,
			role: item.role === "admin" ? "Administrator" : "Agent",
		})),
		user: {
			name: session.user.name || session.user.email || "Signed in",
			email: session.user.email ?? "",
			role: access.membership.role === "admin" ? "Administrator" : "Agent",
		},
		timezone: hours.timezone,
		schedule: hours.schedule,
		holidays: hours.holidays,
		facets,
		onboarding: { done: onboarding.done, total: onboarding.total },
		tasks: onboarding.tasks,
		usagePct,
		gmailMailbox,
		mailInboxes: sidebarInboxes,
	};
}

async function loadMailInboxes(accountId: string): Promise<DeskData["mailInboxes"]> {
	await ensureAnalyticsSchema();
	const rows = await unscopedQuery<{
		id: string;
		name: string;
		email_address: string | null;
	}>(
		`SELECT id, name, email_address
		 FROM inboxes
		 WHERE account_id = $1
		 ORDER BY lower(COALESCE(NULLIF(email_address, ''), name))`,
		[accountId],
	);
	return rows.map((row) => ({
		id: row.id,
		label: row.email_address?.trim() || row.name,
	}));
}
