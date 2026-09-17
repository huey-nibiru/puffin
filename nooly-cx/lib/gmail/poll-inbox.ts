import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { emails } from "@/db/schema";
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
const INGEST_CONCURRENCY = 3;

export async function pollGmailInbox(): Promise<PollInboxResult> {
	const gmail = getGmailClient();
	const result: PollInboxResult = {
		scanned: 0,
		ingested: 0,
		skipped: 0,
		errors: [],
	};

	let pageToken: string | undefined;
	do {
		const listResponse = await gmail.users.messages.list({
			userId: "me",
			q: INBOX_QUERY,
			maxResults: 50,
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
