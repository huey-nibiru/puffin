import { asc, eq, inArray } from "drizzle-orm";
import type { gmail_v1 } from "googleapis";
import { db, unscopedQuery } from "@/db";
import { emails } from "@/db/schema";
import { isDamagedOrderAlertEmail } from "@/lib/triage/damaged-order-alert";
import { classifyEmail } from "@/lib/triage/classify-email";
import { workspaceIdForQuery } from "@/lib/workspace";
import { getGmailClient } from "./client";
import { ingestGmailMessage } from "./ingest-message";

export type PollInboxResult = {
	scanned: number;
	ingested: number;
	skipped: number;
	errors: string[];
	/** Older mail is still waiting on a later batch. */
	pending?: boolean;
};

// Gmail `after:` is exclusive of that calendar day (Pacific Time), so
// 2026/09/14 is the search that includes 2026-09-15 onward.
const INBOX_QUERY = "in:inbox -from:me after:2026/09/14";
// Sent from hello@drinkpuffin.com, so `-from:me` never sees them.
const FLOW_ALERT_QUERY = 'subject:"potential damaged order"';
const INGEST_CONCURRENCY = 3;

export async function pollGmailInbox(): Promise<PollInboxResult> {
	// Flow alerts are sent from this mailbox, so the inbox query never sees
	// them. Sync them first — the inbox scan can run long enough to be cut off.
	const flow = await syncShopifyFlowAlerts();
	const inbox = await ingestGmailQuery(INBOX_QUERY);
	return {
		scanned: inbox.scanned + flow.scanned,
		ingested: inbox.ingested + flow.ingested,
		skipped: inbox.skipped + flow.skipped,
		errors: [...inbox.errors, ...flow.errors],
	};
}

/** Pull Shopify Flow damaged-order alerts into emails, then record them. */
export async function syncShopifyFlowAlerts(): Promise<PollInboxResult> {
	const result = await ingestGmailQuery(FLOW_ALERT_QUERY);
	const recorded = await recordUnclassifiedFlowAlerts();
	if (recorded.failed > 0) {
		result.errors.push(
			`Flow alert triage failed for ${recorded.failed} of ${recorded.processed + recorded.failed} emails`,
		);
	}
	return result;
}

async function recordUnclassifiedFlowAlerts(): Promise<{
	processed: number;
	failed: number;
}> {
	const pending = await db
		.select({
			id: emails.id,
			subject: emails.subject,
		})
		.from(emails)
		.where(eq(emails.classificationStatus, "unclassified"))
		.orderBy(asc(emails.receivedAt));

	const flowAlerts = pending.filter((email) => isDamagedOrderAlertEmail(email));
	console.log(
		`[flow-alerts] recording ${flowAlerts.length} unclassified alerts`,
	);
	let processed = 0;
	let failed = 0;
	for (const email of flowAlerts) {
		try {
			await classifyEmail(email.id);
			processed++;
		} catch (error) {
			failed++;
			console.error(`[flow-alerts] triage failed for ${email.id}:`, error);
		}
	}
	return { processed, failed };
}

/** Everything except drafts, spam, trash, and chats. Read one page at a time. */
const MAILBOX_QUERY = "in:anywhere -in:draft -in:trash -in:spam -in:chats";
const BATCH_SIZE = 25;

type SyncState = {
	mailbox: string;
	pageToken: string | null;
	historyId: string | null;
	backfillDone: boolean;
};

let syncTableReady: Promise<void> | null = null;

function ensureSyncTable(): Promise<void> {
	syncTableReady ??= unscopedQuery(
		`CREATE TABLE IF NOT EXISTS gmail_sync_state (
			workspace_id uuid NOT NULL,
			mailbox varchar(320) NOT NULL,
			page_token text,
			history_id varchar(64),
			backfill_done boolean NOT NULL DEFAULT false,
			updated_at timestamptz NOT NULL DEFAULT now(),
			PRIMARY KEY (workspace_id, mailbox)
		)`,
	).then(() => undefined);
	return syncTableReady;
}

async function readSync(workspaceId: string, mailbox: string): Promise<SyncState | null> {
	const rows = await unscopedQuery<{
		page_token: string | null;
		history_id: string | null;
		backfill_done: boolean;
	}>(
		`SELECT page_token, history_id, backfill_done
		 FROM gmail_sync_state
		 WHERE workspace_id = $1 AND mailbox = $2`,
		[workspaceId, mailbox],
	);
	const row = rows[0];
	if (!row) return null;
	return {
		mailbox,
		pageToken: row.page_token,
		historyId: row.history_id,
		backfillDone: row.backfill_done === true,
	};
}

async function writeSync(workspaceId: string, state: SyncState): Promise<void> {
	await unscopedQuery(
		`INSERT INTO gmail_sync_state (
			workspace_id, mailbox, page_token, history_id, backfill_done, updated_at
		) VALUES ($1, $2, $3, $4, $5, now())
		ON CONFLICT (workspace_id, mailbox) DO UPDATE SET
			page_token = EXCLUDED.page_token,
			history_id = EXCLUDED.history_id,
			backfill_done = EXCLUDED.backfill_done,
			updated_at = now()`,
		[workspaceId, state.mailbox, state.pageToken, state.historyId, state.backfillDone],
	);
}

/** Starts the same batched read the open inbox continues. */
export async function importRecentMailbox(): Promise<PollInboxResult> {
	const workspaceId = await workspaceIdForQuery();
	if (!workspaceId) {
		return { scanned: 0, ingested: 0, skipped: 0, errors: ["No workspace"] };
	}
	return scanRecentMailbox(workspaceId);
}

export async function forgetMailboxScan(workspaceId: string) {
	await ensureSyncTable();
	await unscopedQuery(`DELETE FROM gmail_sync_state WHERE workspace_id = $1`, [workspaceId]);
}

const SKIPPED_LABELS = new Set(["DRAFT", "SPAM", "TRASH", "CHAT"]);

/**
 * One batch of the connected mailbox. Pages continue on the next call until
 * the mailbox is stored, then new mail follows Gmail history.
 */
export async function scanRecentMailbox(
	workspaceId: string,
	allowReset = true,
): Promise<PollInboxResult> {
	await ensureSyncTable();
	const gmail = await getGmailClient();
	const profile = await gmail.users.getProfile({
		userId: "me",
		fields: "emailAddress,historyId",
	});
	const mailbox = (profile.data.emailAddress ?? "").trim().toLowerCase();
	const profileHistoryId = profile.data.historyId ?? null;
	let state = await readSync(workspaceId, mailbox);
	if (!state) {
		state = {
			mailbox,
			pageToken: null,
			historyId: profileHistoryId,
			backfillDone: false,
		};
		await writeSync(workspaceId, state);
	} else if (!state.historyId && profileHistoryId) {
		state.historyId = profileHistoryId;
	}

	const result: PollInboxResult = {
		scanned: 0,
		ingested: 0,
		skipped: 0,
		errors: [],
		pending: !state.backfillDone,
	};

	if (!state.backfillDone) {
		try {
			const page = await ingestGmailQuery(MAILBOX_QUERY, 1, {
				pageSize: BATCH_SIZE,
				pageToken: state.pageToken,
			});
			addResult(result, page);
			state.pageToken = page.nextPageToken;
			state.backfillDone = page.nextPageToken == null;
			result.pending = !state.backfillDone;
			await writeSync(workspaceId, state);
		} catch (error) {
			if (allowReset && state.pageToken && isBadPageToken(error)) {
				await writeSync(workspaceId, { ...state, pageToken: null });
				return scanRecentMailbox(workspaceId, false);
			}
			throw error;
		}
	}

	if (state.historyId) {
		try {
			const history = await ingestHistory(gmail, state.historyId);
			addResult(result, history.result);
			state.historyId = history.historyId;
			await writeSync(workspaceId, state);
		} catch (error) {
			if (allowReset && isHistoryExpired(error)) {
				await writeSync(workspaceId, {
					mailbox,
					pageToken: null,
					historyId: profileHistoryId,
					backfillDone: false,
				});
				return scanRecentMailbox(workspaceId, false);
			}
			throw error;
		}
	}

	return result;
}

function addResult(target: PollInboxResult, extra: PollInboxResult) {
	target.scanned += extra.scanned;
	target.ingested += extra.ingested;
	target.skipped += extra.skipped;
	if (extra.errors.length > 0) {
		target.errors.push(...extra.errors.slice(0, 20));
	}
}

async function ingestGmailQuery(
	query: string,
	maxPages = Number.POSITIVE_INFINITY,
	options?: { pageSize?: number; stopWhenPageKnown?: boolean; pageToken?: string | null },
): Promise<PollInboxResult & { nextPageToken: string | null }> {
	const gmail = await getGmailClient();
	const result: PollInboxResult & { nextPageToken: string | null } = {
		scanned: 0,
		ingested: 0,
		skipped: 0,
		errors: [],
		nextPageToken: null,
	};

	let pageToken = options?.pageToken || undefined;
	let pages = 0;
	do {
		pages += 1;
		const listResponse = await gmail.users.messages.list({
			userId: "me",
			q: query,
			maxResults: options?.pageSize ?? 50,
			pageToken,
			fields: "nextPageToken,messages/id",
		});

		const messageRefs = (listResponse.data.messages ?? []).filter(
			(message): message is { id: string } => Boolean(message.id),
		);
		pageToken = listResponse.data.nextPageToken ?? undefined;
		if (messageRefs.length === 0) continue;

		result.scanned += messageRefs.length;

		const existingRows = await db
			.select({
				gmailMessageId: emails.gmailMessageId,
			})
			.from(emails)
			.where(
				inArray(
					emails.gmailMessageId,
					messageRefs.map((message) => message.id),
				),
			);
		const existingIds = new Set(
			existingRows.map((row) => row.gmailMessageId),
		);

		const unknown = messageRefs.filter(
			(message) => !existingIds.has(message.id),
		);
		result.skipped += messageRefs.length - unknown.length;
		if (unknown.length === 0 && options?.stopWhenPageKnown) break;

		await mapPool(unknown, INGEST_CONCURRENCY, async (messageRef) => {
			await ingestMessageById(gmail, messageRef.id, result);
		});
	} while (pageToken && pages < maxPages);

	result.nextPageToken = pageToken ?? null;
	return result;
}

async function mapPool<T>(
	items: T[],
	limit: number,
	fn: (item: T) => Promise<void>,
): Promise<void> {
	if (items.length === 0) return;
	let next = 0;
	const workers = Array.from(
		{ length: Math.min(limit, items.length) },
		async () => {
			while (next < items.length) {
				const index = next;
				next += 1;
				await fn(items[index]!);
			}
		},
	);
	await Promise.all(workers);
}

async function ingestMessageById(
	gmail: gmail_v1.Gmail,
	messageId: string,
	result: PollInboxResult,
) {
	try {
		const messageResponse = await gmail.users.messages.get({
			userId: "me",
			id: messageId,
			format: "full",
		});
		const ingested = await ingestGmailMessage({
			gmail,
			message: messageResponse.data,
		});
		if (ingested.status === "ingested") result.ingested += 1;
		else result.skipped += 1;
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unknown ingestion error";
		const cause =
			error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
		result.errors.push(cause ? `${messageId}: ${message} (${cause})` : `${messageId}: ${message}`);
	}
}

async function ingestHistory(
	gmail: gmail_v1.Gmail,
	cursor: string,
): Promise<{ result: PollInboxResult; historyId: string }> {
	const result: PollInboxResult = {
		scanned: 0,
		ingested: 0,
		skipped: 0,
		errors: [],
	};
	let latest = cursor;
	const response = await gmail.users.history.list({
		userId: "me",
		startHistoryId: cursor,
		historyTypes: ["messageAdded"],
		maxResults: 100,
	});
	const nextPageToken = response.data.nextPageToken ?? undefined;
	const head = response.data.historyId ?? latest;
	const added: string[] = [];
	for (const record of response.data.history ?? []) {
		if (record.id) latest = record.id;
		for (const item of record.messagesAdded ?? []) {
			const message = item.message;
			if (!message?.id) continue;
			const labels = message.labelIds ?? [];
			if (labels.some((label) => SKIPPED_LABELS.has(label.toUpperCase()))) {
				result.skipped += 1;
				continue;
			}
			added.push(message.id);
		}
	}
	result.scanned += added.length;
	await mapPool(added, INGEST_CONCURRENCY, async (messageId) => {
		await ingestMessageById(gmail, messageId, result);
	});

	return { result, historyId: nextPageToken ? latest : head };
}

function isHistoryExpired(error: unknown): boolean {
	if (!error || typeof error !== "object") return false;
	const code = (error as { code?: number | string }).code;
	const status = (error as { response?: { status?: number } }).response?.status;
	return code === 404 || code === "404" || status === 404;
}

function isBadPageToken(error: unknown): boolean {
	if (!error || typeof error !== "object") return false;
	const code = (error as { code?: number | string }).code;
	const status = (error as { response?: { status?: number } }).response?.status;
	if (code !== 400 && code !== "400" && status !== 400) return false;
	const message = error instanceof Error ? error.message : "";
	return /page.?token|invalid argument/i.test(message);
}
