import { unscopedQuery, withUnscopedTransaction } from "@/db";
import { ensureAnalyticsSchema } from "@/lib/analytics/ddl";
import { formFromParts, type InboxFormValues } from "./model";
import { saveInboxPatch, type Query } from "./patch";
import { inboxOwnsMailbox } from "./policy";

export type InboxListRow = {
	id: string;
	name: string;
	emailAddress: string | null;
	channelType: string;
	status: "connected" | "incomplete" | "disconnected";
	storeName: string | null;
};

export type InboxDetail = {
	id: string;
	accountId: string;
	name: string;
	emailAddress: string | null;
	channelType: string;
	status: "connected" | "incomplete" | "disconnected";
	form: InboxFormValues;
};

export type AgentOption = {
	id: string;
	name: string;
	email: string;
	lastLoginAt: string | null;
};

export type LabelOption = { id: string; name: string };
export type StoreOption = { id: string; name: string; domain: string };

type InboxRow = {
	id: string;
	account_id: string;
	name: string;
	channel_type: string;
	email_address: string | null;
	status: string;
	store_id: string | null;
	outgoing_paused: boolean;
	sender_name_type: string;
	bcc_email: string | null;
	add_business_name: boolean;
	agent_signatures_enabled: boolean;
	ai_signature_enabled: boolean;
	ai_signature: string | null;
	auto_assignment: boolean;
	reassign_reopened_offline: boolean;
	merge_duplicate_emails: boolean;
};

function asStatus(value: string): InboxListRow["status"] {
	if (value === "connected" || value === "disconnected") return value;
	return "incomplete";
}

async function ready() {
	await ensureAnalyticsSchema();
}

export async function listInboxes(accountId: string): Promise<{
	rows: InboxListRow[];
	counts: { all: number; connected: number; incomplete: number; disconnected: number };
}> {
	await ready();
	await ensureDefaultInbox(accountId);
	const rows = await unscopedQuery<{
		id: string;
		name: string;
		email_address: string | null;
		channel_type: string;
		status: string;
		store_name: string | null;
	}>(
		`SELECT i.id, i.name, i.email_address, i.channel_type, i.status, s.name AS store_name
		 FROM inboxes i
		 LEFT JOIN stores s ON s.id = i.store_id
		 WHERE i.account_id = $1
		 ORDER BY i.name ASC`,
		[accountId],
	);
	const mapped = rows.map((row) => ({
		id: row.id,
		name: row.name,
		emailAddress: row.email_address,
		channelType: row.channel_type,
		status: asStatus(row.status),
		storeName: row.store_name,
	}));
	return {
		rows: mapped,
		counts: {
			all: mapped.length,
			connected: mapped.filter((row) => row.status === "connected").length,
			incomplete: mapped.filter((row) => row.status === "incomplete").length,
			disconnected: mapped.filter((row) => row.status === "disconnected").length,
		},
	};
}

export async function getInbox(accountId: string, inboxId: string): Promise<InboxDetail | null> {
	await ready();
	const [row] = await unscopedQuery<InboxRow>(
		`SELECT id, account_id, name, channel_type, email_address, status, store_id,
		        outgoing_paused, sender_name_type, bcc_email, add_business_name,
		        agent_signatures_enabled, ai_signature_enabled, ai_signature,
		        auto_assignment, reassign_reopened_offline, merge_duplicate_emails
		 FROM inboxes
		 WHERE id = $1 AND account_id = $2`,
		[inboxId, accountId],
	);
	if (!row) return null;
	const members = await unscopedQuery<{ user_id: string }>(
		`SELECT user_id FROM inbox_members WHERE inbox_id = $1 ORDER BY user_id`,
		[inboxId],
	);
	const [hours] = await unscopedQuery<{
		enabled: boolean;
		timezone: string;
		schedule: unknown;
		out_of_hours_message: string;
	}>(
		`SELECT enabled, timezone, schedule, out_of_hours_message
		 FROM inbox_business_hours WHERE inbox_id = $1`,
		[inboxId],
	);
	const [csat] = await unscopedQuery<{
		enabled: boolean;
		logo_url: string | null;
		brand_color: string | null;
		header: string | null;
		message_html: string;
		rating_words: string[] | null;
		sending_delay_minutes: number;
		rating_change_window_minutes: number;
		review_routing_enabled: boolean;
		positive_redirect_url: string | null;
		positive_query_params: unknown;
		negative_redirect_url: string | null;
		negative_query_params: unknown;
		allowed_label_ids: string[] | null;
		excluded_senders: string[] | null;
	}>(
		`SELECT enabled, logo_url, brand_color, header, message_html, rating_words,
		        sending_delay_minutes, rating_change_window_minutes, review_routing_enabled,
		        positive_redirect_url, positive_query_params, negative_redirect_url,
		        negative_query_params, allowed_label_ids, excluded_senders
		 FROM inbox_csat_settings WHERE inbox_id = $1`,
		[inboxId],
	);
	return {
		id: row.id,
		accountId: row.account_id,
		name: row.name,
		emailAddress: row.email_address,
		channelType: row.channel_type,
		status: asStatus(row.status),
		form: formFromParts({
			name: row.name,
			outgoingPaused: row.outgoing_paused,
			senderNameType: row.sender_name_type,
			bccEmail: row.bcc_email,
			addBusinessName: row.add_business_name,
			agentSignaturesEnabled: row.agent_signatures_enabled,
			aiSignatureEnabled: row.ai_signature_enabled,
			aiSignature: row.ai_signature,
			memberIds: members.map((member) => member.user_id),
			autoAssignment: row.auto_assignment,
			reassignReopenedOffline: row.reassign_reopened_offline,
			mergeDuplicateEmails: row.merge_duplicate_emails,
			storeId: row.store_id,
			hours: hours
				? {
						enabled: hours.enabled,
						timezone: hours.timezone,
						schedule: hours.schedule,
						outOfHoursMessage: hours.out_of_hours_message,
					}
				: null,
			csat: csat
				? {
						enabled: csat.enabled,
						logoUrl: csat.logo_url,
						brandColor: csat.brand_color,
						header: csat.header,
						messageHtml: csat.message_html,
						ratingWords: csat.rating_words,
						sendingDelayMinutes: csat.sending_delay_minutes,
						ratingChangeWindowMinutes: csat.rating_change_window_minutes,
						reviewRoutingEnabled: csat.review_routing_enabled,
						positiveRedirectUrl: csat.positive_redirect_url,
						positiveQueryParams: csat.positive_query_params,
						negativeRedirectUrl: csat.negative_redirect_url,
						negativeQueryParams: csat.negative_query_params,
						allowedLabelIds: csat.allowed_label_ids,
						excludedSenders: csat.excluded_senders,
					}
				: null,
		}),
	};
}

export async function listAgents(accountId: string): Promise<AgentOption[]> {
	await ready();
	const rows = await unscopedQuery<{
		id: string;
		name: string | null;
		email: string;
		last_login_at: Date | null;
	}>(
		`SELECT u.id, u.name, u.email, u.last_login_at
		 FROM memberships m
		 JOIN users u ON u.id = m.user_id
		 WHERE m.workspace_id = $1 AND m.status = 'active'
		 ORDER BY COALESCE(u.name, u.email)`,
		[accountId],
	);
	return rows.map((row) => ({
		id: row.id,
		name: row.name?.trim() || row.email,
		email: row.email,
		lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
	}));
}

export async function listLabels(accountId: string): Promise<LabelOption[]> {
	await ready();
	const rows = await unscopedQuery<LabelOption>(
		`SELECT id, name FROM labels WHERE account_id = $1 ORDER BY name`,
		[accountId],
	);
	return rows;
}

export async function listStores(accountId: string): Promise<StoreOption[]> {
	await ready();
	await ensureStore(accountId);
	return unscopedQuery<StoreOption>(
		`SELECT id, name, domain FROM stores WHERE account_id = $1 ORDER BY name`,
		[accountId],
	);
}

export async function saveInbox(input: {
	accountId: string;
	inboxId: string;
	actorId: string;
	current: InboxFormValues;
	patch: unknown;
}): Promise<{ settings: InboxFormValues; flushed: number }> {
	const [agents, labels, stores] = await Promise.all([
		listAgents(input.accountId),
		listLabels(input.accountId),
		listStores(input.accountId),
	]);
	const wasPaused = input.current.outgoingPaused;
	const saved = await withUnscopedTransaction((query) =>
		saveInboxPatch(query as Query, {
			...input,
			memberIds: agents.map((agent) => agent.id),
			labelIds: labels.map((label) => label.id),
			storeIds: stores.map((store) => store.id),
			manageTransaction: false,
		}),
	);
	let flushed = 0;
	if (wasPaused && !saved.settings.outgoingPaused) {
		flushed = await flushOutboundQueue(input.accountId, input.inboxId);
	}
	return { settings: saved.settings, flushed };
}

export async function createInbox(accountId: string, memberId: string | null): Promise<string> {
	await ready();
	const existing = await unscopedQuery<{ name: string }>(
		`SELECT name FROM inboxes WHERE account_id = $1`,
		[accountId],
	);
	const taken = new Set(existing.map((row) => row.name));
	let name = "New inbox";
	for (let index = 2; taken.has(name); index += 1) name = `New inbox ${index}`;
	const [row] = await unscopedQuery<{ id: string }>(
		`INSERT INTO inboxes (account_id, name, channel_type, status)
		 VALUES ($1, $2, 'email', 'incomplete')
		 RETURNING id`,
		[accountId, name],
	);
	if (!row) throw new Error("Could not create the inbox");
	if (memberId) {
		await unscopedQuery(
			`INSERT INTO inbox_members (inbox_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
			[row.id, memberId],
		);
	}
	return row.id;
}

export async function inboxRemovalPlan(
	accountId: string,
	inboxId: string,
): Promise<{ exists: boolean; removeMailbox: boolean }> {
	await ready();
	const [inbox] = await unscopedQuery<{ channel_type: string; email_address: string | null }>(
		`SELECT channel_type, email_address FROM inboxes WHERE id = $1 AND account_id = $2`,
		[inboxId, accountId],
	);
	if (!inbox) return { exists: false, removeMailbox: false };
	const [workspace] = await unscopedQuery<{ gmail_mailbox: string | null }>(
		`SELECT gmail_mailbox FROM workspaces WHERE id = $1`,
		[accountId],
	);
	const [count] = await unscopedQuery<{ total: string }>(
		`SELECT count(*)::text AS total FROM inboxes WHERE account_id = $1 AND channel_type = 'email'`,
		[accountId],
	);
	return {
		exists: true,
		removeMailbox: inboxOwnsMailbox({
			channelType: inbox.channel_type,
			emailAddress: inbox.email_address,
			gmailMailbox: workspace?.gmail_mailbox ?? null,
			emailInboxCount: Number(count?.total ?? 0),
		}),
	};
}

/** Removes the inbox. A mailbox inbox also drops its messages and must be disconnected. */
export async function deleteInbox(
	accountId: string,
	inboxId: string,
	removeMailbox?: boolean,
): Promise<boolean> {
	const plan = await inboxRemovalPlan(accountId, inboxId);
	if (!plan.exists) return false;
	const dropMailbox = removeMailbox ?? plan.removeMailbox;
	await withUnscopedTransaction(async (query) => {
		if (dropMailbox) await deleteMailboxMessages(query, accountId);
		await query(`DELETE FROM conversations WHERE account_id = $1 AND inbox_id = $2`, [
			accountId,
			inboxId,
		]);
		await query(`DELETE FROM inboxes WHERE id = $1 AND account_id = $2`, [inboxId, accountId]);
	});
	return dropMailbox;
}

/** Puts the connected mailbox back after it was deleted, or marks the matching inbox connected. */
export async function attachConnectedMailbox(accountId: string, email: string): Promise<void> {
	await ready();
	const mailbox = email.trim().toLowerCase();
	if (!mailbox) return;
	const [match] = await unscopedQuery<{ id: string }>(
		`SELECT id FROM inboxes
		 WHERE account_id = $1 AND lower(email_address) = lower($2)
		 LIMIT 1`,
		[accountId, mailbox],
	);
	if (match) {
		await unscopedQuery(
			`UPDATE inboxes
			 SET email_address = $2, status = 'connected', updated_at = now()
			 WHERE id = $1`,
			[match.id, mailbox],
		);
		return;
	}
	await ensureStore(accountId);
	const local = mailbox.split("@")[0] || "Support";
	const name = await uniqueInboxName(accountId, `${local} inbox`);
	const [inbox] = await unscopedQuery<{ id: string }>(
		`INSERT INTO inboxes (account_id, name, channel_type, email_address, status, store_id)
		 VALUES (
		   $1, $2, 'email', $3, 'connected',
		   (SELECT id FROM stores WHERE account_id = $1 ORDER BY created_at LIMIT 1)
		 )
		 RETURNING id`,
		[accountId, name, mailbox],
	);
	if (inbox) await addAdminMember(accountId, inbox.id);
}

async function ensureStore(accountId: string): Promise<void> {
	const [workspace] = await unscopedQuery<{ shopify_shop_domain: string | null; name: string }>(
		`SELECT shopify_shop_domain, name FROM workspaces WHERE id = $1`,
		[accountId],
	);
	const domain = workspace?.shopify_shop_domain?.trim();
	if (!domain) return;
	const storeName = domain.replace(/\.myshopify\.com$/i, "") || workspace?.name || domain;
	await unscopedQuery(
		`INSERT INTO stores (account_id, name, domain)
		 VALUES ($1, $2, $3)
		 ON CONFLICT (account_id, domain) DO NOTHING`,
		[accountId, storeName, domain],
	);
}

async function uniqueInboxName(accountId: string, base: string): Promise<string> {
	const existing = await unscopedQuery<{ name: string }>(
		`SELECT name FROM inboxes WHERE account_id = $1`,
		[accountId],
	);
	const taken = new Set(existing.map((row) => row.name));
	if (!taken.has(base)) return base;
	for (let index = 2; index < 100; index += 1) {
		const name = `${base} ${index}`;
		if (!taken.has(name)) return name;
	}
	return `${base} ${existing.length + 1}`;
}

async function addAdminMember(accountId: string, inboxId: string): Promise<void> {
	const [admin] = await unscopedQuery<{ user_id: string }>(
		`SELECT user_id FROM memberships
		 WHERE workspace_id = $1 AND role = 'admin' AND status = 'active'
		 ORDER BY approved_at NULLS LAST
		 LIMIT 1`,
		[accountId],
	);
	if (!admin) return;
	await unscopedQuery(
		`INSERT INTO inbox_members (inbox_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
		[inboxId, admin.user_id],
	);
}

async function deleteMailboxMessages(query: Query, accountId: string): Promise<void> {
	const threads = await query<{ gmail_thread_id: string }>(
		`SELECT DISTINCT gmail_thread_id
		 FROM emails
		 WHERE workspace_id = $1`,
		[accountId],
	);
	const ids = threads.map((row) => row.gmail_thread_id);
	if (ids.length === 0) return;
	const ticketIds = `(SELECT id FROM tickets WHERE workspace_id = $1 AND gmail_thread_id = ANY($2::varchar[]))`;
	await query(
		`UPDATE replies
		 SET action_id = NULL
		 WHERE workspace_id = $1
		   AND (gmail_thread_id = ANY($2::varchar[]) OR ticket_id IN ${ticketIds})`,
		[accountId, ids],
	);
	await query(
		`DELETE FROM replies
		 WHERE workspace_id = $1
		   AND (gmail_thread_id = ANY($2::varchar[]) OR ticket_id IN ${ticketIds})`,
		[accountId, ids],
	);
	await query(
		`UPDATE order_updates
		 SET email_id = NULL, ticket_id = NULL
		 WHERE workspace_id = $1
		   AND (
		     ticket_id IN ${ticketIds}
		     OR email_id IN (
		       SELECT id FROM emails
		       WHERE workspace_id = $1 AND gmail_thread_id = ANY($2::varchar[])
		     )
		   )`,
		[accountId, ids],
	);
	await query(
		`DELETE FROM emails
		 WHERE workspace_id = $1 AND gmail_thread_id = ANY($2::varchar[])`,
		[accountId, ids],
	);
	await query(
		`DELETE FROM tickets
		 WHERE workspace_id = $1 AND gmail_thread_id = ANY($2::varchar[])`,
		[accountId, ids],
	);
}

async function ensureDefaultInbox(accountId: string): Promise<void> {
	await ensureStore(accountId);
	const [count] = await unscopedQuery<{ total: string }>(
		`SELECT count(*)::text AS total FROM inboxes WHERE account_id = $1`,
		[accountId],
	);
	if (Number(count?.total ?? 0) > 0) return;
	const [workspace] = await unscopedQuery<{
		gmail_mailbox: string | null;
		gmail_connected: boolean;
	}>(
		`SELECT gmail_mailbox, gmail_connected FROM workspaces WHERE id = $1`,
		[accountId],
	);
	const mailbox = workspace?.gmail_mailbox?.trim() || null;
	if (!mailbox || !workspace?.gmail_connected) return;
	await attachConnectedMailbox(accountId, mailbox);
}

export async function flushOutboundQueue(accountId: string, inboxId: string): Promise<number> {
	const rows = await unscopedQuery<{ id: string; payload: Record<string, unknown> }>(
		`SELECT id, payload FROM outbound_queue
		 WHERE account_id = $1 AND inbox_id = $2 AND flushed_at IS NULL
		 ORDER BY created_at`,
		[accountId, inboxId],
	);
	if (!rows.length) return 0;
	const { sendGmailThreadReply } = await import("@/lib/gmail/send-reply");
	let flushed = 0;
	for (const row of rows) {
		const payload = row.payload ?? {};
		await sendGmailThreadReply({
			threadId: String(payload.threadId ?? ""),
			inReplyToGmailMessageId: (payload.inReplyToGmailMessageId as string | null) ?? null,
			toEmail: String(payload.toEmail ?? ""),
			toName: (payload.toName as string | null) ?? null,
			ccEmail: (payload.ccEmail as string | string[] | null) ?? null,
			subject: (payload.subject as string | null) ?? null,
			bodyText: String(payload.bodyText ?? ""),
			bodyHtml: (payload.bodyHtml as string | null) ?? null,
			ignorePause: true,
			kind: payload.kind === "ai" ? "ai" : "agent",
		});
		await unscopedQuery(`UPDATE outbound_queue SET flushed_at = now() WHERE id = $1`, [row.id]);
		flushed += 1;
	}
	return flushed;
}

export async function enqueueOutbound(
	accountId: string,
	inboxId: string,
	payload: Record<string, unknown>,
): Promise<void> {
	await ready();
	await unscopedQuery(
		`INSERT INTO outbound_queue (account_id, inbox_id, payload) VALUES ($1, $2, $3::jsonb)`,
		[accountId, inboxId, JSON.stringify(payload)],
	);
}
