import { eq, inArray } from "drizzle-orm";
import type { gmail_v1 } from "googleapis";
import { db } from "@/db";
import { emails, replies } from "@/db/schema";
import { createTtlCache } from "@/lib/ttl-cache";
import { getGmailClient } from "./client";
import { ingestGmailMessage } from "./ingest-message";
import { recipientsFromGmailMessage } from "./parse-message";
import { isSyntheticGmailThreadId } from "./send-reply";

const threadSyncCache = createTtlCache<SyncGmailThreadResult>(15_000, 80);

export type SyncGmailThreadResult = {
	ingested: number;
	/** Messages whose To/Cc/Bcc were filled in from Gmail on this sync. */
	recipientsUpdated: number;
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
		return { ingested: 0, recipientsUpdated: 0, errors: [] };
	}

	if (!options?.force && threadSyncCache.peek(threadId)) {
		return { ingested: 0, recipientsUpdated: 0, errors: [] };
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
	const gmail = await getGmailClient();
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
			return { ingested: 0, recipientsUpdated: 0, errors: [] };
		}
		return { ingested: 0, recipientsUpdated: 0, errors: [message] };
	}

	if (remoteIds.length === 0) {
		return { ingested: 0, recipientsUpdated: 0, errors: [] };
	}

	const [knownEmails, knownReplies] = await Promise.all([
		db
			.select({
				id: emails.id,
				gmailMessageId: emails.gmailMessageId,
				ticketId: emails.ticketId,
				ccRecipients: emails.ccRecipients,
			})
			.from(emails)
			.where(inArray(emails.gmailMessageId, remoteIds)),
		db
			.select({
				id: replies.id,
				gmailMessageId: replies.gmailMessageId,
				ticketId: replies.ticketId,
				ccRecipients: replies.ccRecipients,
			})
			.from(replies)
			.where(inArray(replies.gmailMessageId, remoteIds)),
	]);

	const known = new Set<string>([
		...knownEmails.map((row) => row.gmailMessageId),
		...knownReplies
			.map((row) => row.gmailMessageId)
			.filter((id): id is string => Boolean(id)),
	]);
	const unlinkedMessageIds = [
		...knownEmails
			.filter((row) => !row.ticketId)
			.map((row) => row.gmailMessageId),
		...knownReplies
			.filter((row) => !row.ticketId && row.gmailMessageId)
			.map((row) => row.gmailMessageId as string),
	];
	const newIds = remoteIds.filter((id) => !known.has(id));
	const result: SyncGmailThreadResult = {
		ingested: 0,
		recipientsUpdated: 0,
		errors: [],
	};

	const emailsMissingRecipients = knownEmails.filter(
		(row) => row.ccRecipients == null,
	);
	const repliesMissingRecipients = knownReplies.filter(
		(row) => row.gmailMessageId && row.ccRecipients == null,
	);
	if (emailsMissingRecipients.length > 0 || repliesMissingRecipients.length > 0) {
		try {
			const updated = await backfillThreadRecipients({
				gmail,
				threadId,
				emails: emailsMissingRecipients,
				replies: repliesMissingRecipients.flatMap((row) =>
					row.gmailMessageId
						? [{ id: row.id, gmailMessageId: row.gmailMessageId }]
						: [],
				),
			});
			result.recipientsUpdated += updated;
		} catch (error) {
			const messageText =
				error instanceof Error ? error.message : "Unknown recipient sync error";
			result.errors.push(messageText);
		}
	}

	// Re-run ingest for rows that exist but never linked to a ticket so
	// they can be promoted into the open conversation.
	for (const messageId of unlinkedMessageIds) {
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
			if (ingested.status === "ingested" || ingested.status === "exists") {
				result.ingested += 1;
			}
		} catch (error) {
			const messageText =
				error instanceof Error ? error.message : "Unknown ingestion error";
			result.errors.push(`${messageId}: ${messageText}`);
		}
	}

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

/**
 * Older rows stored only the first To address. Read To/Cc/Bcc from Gmail once
 * and persist them. A null cc list means "not captured yet"; an empty array
 * means the header was absent, so we don't fetch the thread again.
 */
async function backfillThreadRecipients(options: {
	gmail: gmail_v1.Gmail;
	threadId: string;
	emails: { id: string; gmailMessageId: string }[];
	replies: { id: string; gmailMessageId: string }[];
}): Promise<number> {
	const thread = await options.gmail.users.threads.get({
		userId: "me",
		id: options.threadId,
		format: "metadata",
		metadataHeaders: ["To", "Cc", "Bcc"],
	});
	const byId = new Map(
		(thread.data.messages ?? [])
			.filter((message) => message.id)
			.map((message) => [message.id as string, message]),
	);

	let updated = 0;
	const now = new Date();
	for (const row of options.emails) {
		const message = byId.get(row.gmailMessageId);
		if (!message) continue;
		const recipients = recipientsFromGmailMessage(message);
		await db
			.update(emails)
			.set({
				toRecipients: recipients.to,
				ccRecipients: recipients.cc,
				bccRecipients: recipients.bcc,
				updatedAt: now,
			})
			.where(eq(emails.id, row.id));
		updated += 1;
	}
	for (const row of options.replies) {
		const message = byId.get(row.gmailMessageId);
		if (!message) continue;
		const recipients = recipientsFromGmailMessage(message);
		await db
			.update(replies)
			.set({
				toRecipients: recipients.to,
				ccRecipients: recipients.cc,
				bccRecipients: recipients.bcc,
				updatedAt: now,
			})
			.where(eq(replies.id, row.id));
		updated += 1;
	}
	return updated;
}
