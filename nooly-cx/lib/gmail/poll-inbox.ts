import { eq } from "drizzle-orm";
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
				const existing = await db.query.emails.findFirst({
					where: eq(emails.gmailMessageId, messageRef.id),
					columns: { id: true, ticketId: true },
				});
				if (existing) {
					if (!existing.ticketId) {
						await attachInboundEmailToExistingTicket(existing.id);
					}
					result.skipped += 1;
					continue;
				}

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
		}
	} while (pageToken);

	return result;
}
