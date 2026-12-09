import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { emails } from "@/db/schema";
import { isDamagedOrderAlertEmail } from "@/lib/triage/damaged-order-alert";
import { classifyEmail } from "@/lib/triage/classify-email";
import { attachInboundEmailToExistingTicket } from "./attach-to-ticket";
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
// Sent from hello@drinknooly.com, so `-from:me` never sees them.
const FLOW_ALERT_QUERY = 'subject:"potential damaged order"';
const INGEST_CONCURRENCY = 3;
const RECENT_SCAN_LIMIT = 30;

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

let recentScan: Promise<PollInboxResult> | null = null;

/**
 * Imports only the newest inbox messages. A full history scan is too slow
 * to run while the page is loading; this covers mail that arrived since the
 * last visit without walking every message after the cutoff.
 */
export function scanRecentInbox(): Promise<PollInboxResult> {
	if (!recentScan) {
		recentScan = ingestGmailQuery(INBOX_QUERY, {
			maxPages: 1,
			maxResults: RECENT_SCAN_LIMIT,
		}).finally(() => {
			recentScan = null;
		});
	}
	return recentScan;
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
	console.log(`[flow-alerts] recording ${flowAlerts.length} unclassified alerts`);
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

async function ingestGmailQuery(
	query: string,
	options?: { maxPages?: number; maxResults?: number },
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
		const listResponse = await gmail.users.messages.list({
			userId: "me",
			q: query,
			maxResults: options?.maxResults ?? 50,
			pageToken,
			fields: "nextPageToken,messages/id",
		});
		pages += 1;

		const messageRefs = (listResponse.data.messages ?? []).filter(
			(message): message is { id: string } => Boolean(message.id),
		);
		pageToken = listResponse.data.nextPageToken ?? undefined;
		if (messageRefs.length === 0) {
			if (options?.maxPages && pages >= options.maxPages) break;
			continue;
		}

		result.scanned += messageRefs.length;

		const existingRows = await db
			.select({
				id: emails.id,
				gmailMessageId: emails.gmailMessageId,
				ticketId: emails.ticketId,
			})
			.from(emails)
			.where(
				inArray(
					emails.gmailMessageId,
					messageRefs.map((message) => message.id),
				),
			);
		const existingByGmailId = new Map(
			existingRows.map((row) => [row.gmailMessageId, row]),
		);

		const known = messageRefs.filter((message) => existingByGmailId.has(message.id));
		const unknown = messageRefs.filter((message) => !existingByGmailId.has(message.id));

		for (const message of known) {
			const existing = existingByGmailId.get(message.id);
			if (existing && !existing.ticketId) {
				await attachInboundEmailToExistingTicket(existing.id);
			}
			result.skipped += 1;
		}

		await mapPool(unknown, INGEST_CONCURRENCY, async (messageRef) => {
			try {
				const messageResponse = await gmail.users.messages.get({
					userId: "me",
					id: messageRef.id,
					format: "full",
				});

				const ingested = await ingestGmailMessage({
					gmail,
					message: messageResponse.data,
				});

				if (ingested.status === "ingested") {
					result.ingested += 1;
				} else {
					result.skipped += 1;
				}
			} catch (error) {
				const message =
					error instanceof Error ? error.message : "Unknown ingestion error";
				result.errors.push(`${messageRef.id}: ${message}`);
			}
		});
		if (options?.maxPages && pages >= options.maxPages) break;
	} while (pageToken);

	return result;
}

async function mapPool<T>(
	items: T[],
	limit: number,
	fn: (item: T) => Promise<void>,
): Promise<void> {
	if (items.length === 0) return;
	let next = 0;
	const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (next < items.length) {
			const index = next;
			next += 1;
			await fn(items[index]!);
		}
	});
	await Promise.all(workers);
}
