import { eq } from "drizzle-orm";
import type { gmail_v1 } from "googleapis";
import { db } from "@/db";
import { emails, replies } from "@/db/schema";
import { attachInboundEmailToExistingTicket } from "./attach-to-ticket";
import { ingestEmailAttachments } from "./attachments";
import { parseGmailMessage } from "./parse-message";
import { SUPPORT_FROM_EMAIL } from "./send-reply";

const INGEST_AFTER_MS = Date.UTC(2026, 8, 15);

export type IngestGmailMessageResult =
	| { status: "ingested"; emailId: string; ticketId: string | null }
	| { status: "exists"; emailId: string }
	| { status: "skipped" };

function isSupportOutbound(fromEmail: string): boolean {
	return fromEmail.toLowerCase() === SUPPORT_FROM_EMAIL.toLowerCase();
}

/**
 * Stores one Gmail message as an inbound email and, when it belongs to an
 * existing ticket thread, links it immediately.
 */
export async function ingestGmailMessage(options: {
	gmail: gmail_v1.Gmail;
	message: gmail_v1.Schema$Message;
}): Promise<IngestGmailMessageResult> {
	const parsed = parseGmailMessage(options.message);
	if (!parsed || isSupportOutbound(parsed.fromEmail)) {
		return { status: "skipped" };
	}
	if (parsed.receivedAt.getTime() < INGEST_AFTER_MS) {
		return { status: "skipped" };
	}

	const [existingReply] = await db
		.select({ id: replies.id })
		.from(replies)
		.where(eq(replies.gmailMessageId, parsed.gmailMessageId))
		.limit(1);
	if (existingReply) {
		return { status: "skipped" };
	}

	const existing = await db.query.emails.findFirst({
		where: eq(emails.gmailMessageId, parsed.gmailMessageId),
		columns: { id: true, ticketId: true },
	});
	if (existing) {
		if (!existing.ticketId) {
			await attachInboundEmailToExistingTicket(existing.id);
		}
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
		const ticket = await attachInboundEmailToExistingTicket(emailId);
		return {
			status: "ingested",
			emailId,
			ticketId: ticket?.id ?? null,
		};
	} catch (error) {
		await db.delete(emails).where(eq(emails.id, emailId));
		throw error;
	}
}
