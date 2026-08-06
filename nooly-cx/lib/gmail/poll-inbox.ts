import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { getGmailClient } from "./client";
import { parseGmailMessage } from "./parse-message";

export type PollInboxResult = {
	scanned: number;
	ingested: number;
	skipped: number;
	errors: string[];
};

const INBOX_QUERY = "in:inbox -from:me newer_than:30d";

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
		});

		const messageRefs = listResponse.data.messages ?? [];
		pageToken = listResponse.data.nextPageToken ?? undefined;

		for (const messageRef of messageRefs) {
			if (!messageRef.id) {
				continue;
			}

			result.scanned += 1;

			try {
				const existing = await db.query.tickets.findFirst({
					where: eq(tickets.gmailMessageId, messageRef.id),
					columns: { id: true },
				});

				if (existing) {
					result.skipped += 1;
					continue;
				}

				const messageResponse = await gmail.users.messages.get({
					userId: "me",
					id: messageRef.id,
					format: "full",
				});

				const parsed = parseGmailMessage(messageResponse.data);
				if (!parsed) {
					result.skipped += 1;
					continue;
				}

				const inserted = await db
					.insert(tickets)
					.values({
						gmailMessageId: parsed.gmailMessageId,
						gmailThreadId: parsed.gmailThreadId,
						customerEmail: parsed.customerEmail,
						customerName: parsed.customerName,
						subject: parsed.subject,
						bodyText: parsed.bodyText,
						bodyHtml: parsed.bodyHtml,
						receivedAt: parsed.receivedAt,
						status: "new",
					})
					.onConflictDoNothing({ target: tickets.gmailMessageId })
					.returning({ id: tickets.id });

				if (inserted.length > 0) {
					result.ingested += 1;
				} else {
					result.skipped += 1;
				}
			} catch (error) {
				const message =
					error instanceof Error ? error.message : "Unknown ingestion error";
				result.errors.push(`${messageRef.id}: ${message}`);
			}
		}
	} while (pageToken);

	return result;
}
