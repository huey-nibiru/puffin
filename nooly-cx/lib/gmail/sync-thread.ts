import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { emails, replies } from "@/db/schema";
import { createTtlCache } from "@/lib/ttl-cache";
import { getGmailClient } from "./client";
import { ingestGmailMessage } from "./ingest-message";
import { isSyntheticGmailThreadId } from "./send-reply";

const threadSyncCache = createTtlCache<SyncGmailThreadResult>(15_000, 80);

export type SyncGmailThreadResult = {
	ingested: number;
	errors: string[];
};

/**
 * Pulls new messages in a Gmail thread and ingests ones we don't have yet.
 * Used to keep an open ticket conversation current without a full inbox poll.
 */
export async function syncGmailThread(
	threadId: string,
	options?: { force?: boolean },
): Promise<SyncGmailThreadResult> {
	if (!threadId || isSyntheticGmailThreadId(threadId)) {
		return { ingested: 0, errors: [] };
	}

	if (!options?.force && threadSyncCache.peek(threadId)) {
		return { ingested: 0, errors: [] };
	}

	return threadSyncCache.get(
		threadId,
		() => syncGmailThreadNow(threadId),
		options?.force ? { bust: true } : undefined,
	);
}

async function syncGmailThreadNow(
	threadId: string,
): Promise<SyncGmailThreadResult> {
	const gmail = getGmailClient();
	let remoteIds: string[];
	try {
		const thread = await gmail.users.threads.get({
			userId: "me",
			id: threadId,
			format: "minimal",
		});
		remoteIds = (thread.data.messages ?? [])
			.map((message) => message.id)
			.filter((id): id is string => Boolean(id));
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Unknown thread sync error";
		if (/not found|404/i.test(message)) {
			return { ingested: 0, errors: [] };
		}
		return { ingested: 0, errors: [message] };
	}

	if (remoteIds.length === 0) {
		return { ingested: 0, errors: [] };
	}

	const [knownEmails, knownReplies] = await Promise.all([
		db
			.select({ id: emails.gmailMessageId })
			.from(emails)
			.where(inArray(emails.gmailMessageId, remoteIds)),
		db
			.select({ id: replies.gmailMessageId })
			.from(replies)
			.where(inArray(replies.gmailMessageId, remoteIds)),
	]);

	const known = new Set<string>([
		...knownEmails.map((row) => row.id),
		...knownReplies
			.map((row) => row.id)
			.filter((id): id is string => Boolean(id)),
	]);
	const newIds = remoteIds.filter((id) => !known.has(id));
	const result: SyncGmailThreadResult = { ingested: 0, errors: [] };

	for (const messageId of newIds) {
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
			if (ingested.status === "ingested") {
				result.ingested += 1;
			}
		} catch (error) {
			const messageText =
				error instanceof Error ? error.message : "Unknown ingestion error";
			result.errors.push(`${messageId}: ${messageText}`);
		}
	}

	return result;
}
