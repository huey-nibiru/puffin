import { asc, eq, inArray } from "drizzle-orm";
import type { gmail_v1 } from "googleapis";
import { db } from "@/db";
import { emails } from "@/db/schema";
import { isDamagedOrderAlertEmail } from "@/lib/triage/damaged-order-alert";
import { classifyEmail } from "@/lib/triage/classify-email";
import { getGmailClient } from "./client";
import { ingestGmailMessage } from "./ingest-message";

export type PollInboxResult = {
	scanned: number;
	ingested: number;
	skipped: number;
	errors: string[];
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

/** Mail already in the mailbox when it is connected. Drafts, spam, and trash stay out. */
const RECENT_MAIL_QUERY = "newer_than:2d -in:draft -in:trash -in:spam -in:chats";

export async function importRecentMailbox(): Promise<PollInboxResult> {
	return ingestGmailQuery(RECENT_MAIL_QUERY, 4);
}

const historyCursor = new Map<string, string>();

export function forgetMailboxScan(workspaceId: string) {
	historyCursor.delete(workspaceId);
}
const SKIPPED_LABELS = new Set(["DRAFT", "SPAM", "TRASH", "CHAT"]);

/**
 * Incremental mailbox scan for the open inbox. The first pass stores anything
 * recent that is not already saved, then later passes follow Gmail history.
 */
export async function scanRecentMailbox(
	workspaceId: string,
	allowReset = true,
): Promise<PollInboxResult> {
	const gmail = await getGmailClient();
	const cursor = historyCursor.get(workspaceId);
	if (!cursor) {
		const profile = await gmail.users.getProfile({
			userId: "me",
			fields: "historyId",
		});
		const result = await ingestGmailQuery(RECENT_MAIL_QUERY, 4, {
			pageSize: 25,
			stopWhenPageKnown: true,
		});
		if (profile.data.historyId) {
			historyCursor.set(workspaceId, profile.data.historyId);
		}
		return result;
	}

	try {
		return await ingestHistory(gmail, workspaceId, cursor);
	} catch (error) {
		if (!allowReset || !isHistoryExpired(error)) throw error;
		historyCursor.delete(workspaceId);
		return scanRecentMailbox(workspaceId, false);
	}
}

async function ingestGmailQuery(
	query: string,
	maxPages = Number.POSITIVE_INFINITY,
	options?: { pageSize?: number; stopWhenPageKnown?: boolean },
): Promise<PollInboxResult> {
	const gmail = await getGmailClient();
	const result: PollInboxResult = {
		scanned: 0,
		ingested: 0,
		skipped: 0,
		errors: [],
	};

	let pageToken: string | undefined;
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
	workspaceId: string,
	cursor: string,
): Promise<PollInboxResult> {
	const result: PollInboxResult = {
		scanned: 0,
		ingested: 0,
		skipped: 0,
		errors: [],
	};
	let latest = cursor;
	let pageToken: string | undefined;
	let pages = 0;
	let head = cursor;
	do {
		pages += 1;
		const response = await gmail.users.history.list({
			userId: "me",
			startHistoryId: cursor,
			historyTypes: ["messageAdded"],
			pageToken,
			maxResults: 100,
		});
		pageToken = response.data.nextPageToken ?? undefined;
		if (response.data.historyId) head = response.data.historyId;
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
	} while (pageToken && pages < 5);

	historyCursor.set(workspaceId, pageToken ? latest : head);
	return result;
}

function isHistoryExpired(error: unknown): boolean {
	if (!error || typeof error !== "object") return false;
	const code = (error as { code?: number | string }).code;
	const status = (error as { response?: { status?: number } }).response?.status;
	return code === 404 || code === "404" || status === 404;
}
