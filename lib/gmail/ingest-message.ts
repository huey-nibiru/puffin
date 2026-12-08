import { eq } from "drizzle-orm";
import type { gmail_v1 } from "googleapis";
import { db } from "@/db";
import { emails } from "@/db/schema";
import { ingestEmailAttachments } from "./attachments";
import { parseGmailMessage } from "./parse-message";

export type IngestGmailMessageResult =
	| { status: "ingested"; emailId: string; ticketId: null }
	| { status: "exists"; emailId: string }
	| { status: "skipped" };

function gmailHasLabel(
	message: gmail_v1.Schema$Message,
	label: string,
): boolean {
	const needle = label.toUpperCase();
	return (message.labelIds ?? []).some(
		(value) => value.toUpperCase() === needle,
	);
}

/**
 * Stores one Gmail message in the inbox. Ticket matching runs later, on
 * mail that is already saved.
 */
export async function ingestGmailMessage(options: {
	gmail: gmail_v1.Gmail;
	message: gmail_v1.Schema$Message;
}): Promise<IngestGmailMessageResult> {
	const parsed = parseGmailMessage(options.message);
	if (!parsed || gmailHasLabel(options.message, "DRAFT")) {
		return { status: "skipped" };
	}

	const existing = await db.query.emails.findFirst({
		where: eq(emails.gmailMessageId, parsed.gmailMessageId),
		columns: { id: true },
	});
	if (existing) {
		return { status: "exists", emailId: existing.id };
	}

	const inserted = await db
		.insert(emails)
		.values({
			gmailMessageId: parsed.gmailMessageId,
			gmailThreadId: parsed.gmailThreadId,
			fromEmail: parsed.fromEmail,
			fromName: parsed.fromName,
			toEmail: parsed.toEmail,
			subject: parsed.subject,
			bodyText: parsed.bodyText,
			bodyHtml: parsed.bodyHtml,
			receivedAt: parsed.receivedAt,
		})
		.onConflictDoNothing({ target: emails.gmailMessageId })
		.returning({ id: emails.id });

	if (inserted.length === 0) {
		return { status: "skipped" };
	}

	const emailId = inserted[0].id;
	try {
		await ingestEmailAttachments({
			gmail: options.gmail,
			message: options.message,
			emailId,
		});
	} catch (error) {
		console.error(
			"[gmail] saved the message without its attachments",
			error instanceof Error ? error.message : error,
		);
	}

	return { status: "ingested", emailId, ticketId: null };
}
