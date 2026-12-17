import { eq } from "drizzle-orm";
import type { gmail_v1 } from "googleapis";
import { db } from "@/db";
import { emails, replies } from "@/db/schema";
import {
	attachInboundEmailToExistingTicket,
	findTicketForGmailThread,
} from "./attach-to-ticket";
import { ingestEmailAttachments } from "./attachments";
import { parseGmailMessage, type ParsedInboundEmail } from "./parse-message";
import { isDamagedOrderAlertEmail } from "@/lib/triage/damaged-order-alert";
import { isSupportFromEmail } from "./send-reply";

const INGEST_AFTER_MS = Date.UTC(2026, 8, 15);

export type IngestGmailMessageResult =
	| { status: "ingested"; emailId?: string; replyId?: string; ticketId: string | null }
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

function isSupportOutbound(
	message: gmail_v1.Schema$Message,
	fromEmail: string,
): boolean {
	return gmailHasLabel(message, "SENT") || isSupportFromEmail(fromEmail);
}

/**
 * Stores one Gmail message as an inbound email, or as a sent reply when it
 * is outbound from the support inbox, and links it to an existing ticket.
 */
export async function ingestGmailMessage(options: {
	gmail: gmail_v1.Gmail;
	message: gmail_v1.Schema$Message;
}): Promise<IngestGmailMessageResult> {
	const parsed = parseGmailMessage(options.message);
	if (!parsed || gmailHasLabel(options.message, "DRAFT")) {
		return { status: "skipped" };
	}
	// Flow sends these from the support address, often with a Sent copy.
	// They are store alerts, not agent replies.
	const flowAlert = isDamagedOrderAlertEmail(parsed);
	if (!flowAlert && isSupportOutbound(options.message, parsed.fromEmail)) {
		return ingestSupportOutbound(parsed);
	}

	const ticket = await findTicketForGmailThread(parsed.gmailThreadId);
	if (!flowAlert && !ticket && parsed.receivedAt.getTime() < INGEST_AFTER_MS) {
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
			toRecipients: parsed.toRecipients,
			ccRecipients: parsed.ccRecipients,
			bccRecipients: parsed.bccRecipients,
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
		const linked = await attachInboundEmailToExistingTicket(emailId);
		return {
			status: "ingested",
			emailId,
			ticketId: linked?.id ?? ticket?.id ?? null,
		};
	} catch (error) {
		await db.delete(emails).where(eq(emails.id, emailId));
		throw error;
	}
}

/**
 * Agent replies sent from Gmail never land in `emails` (those are inbound-only).
 * Persist them as sent replies so the ticket timeline includes both sides.
 */
async function ingestSupportOutbound(
	parsed: ParsedInboundEmail,
): Promise<IngestGmailMessageResult> {
	const ticket = await findTicketForGmailThread(parsed.gmailThreadId);
	if (ticket?.status === "spam" || ticket?.status === "trash") {
		return { status: "skipped" };
	}

	const [existingReply] = await db
		.select({
			id: replies.id,
			ticketId: replies.ticketId,
			gmailThreadId: replies.gmailThreadId,
		})
		.from(replies)
		.where(eq(replies.gmailMessageId, parsed.gmailMessageId))
		.limit(1);
	if (existingReply) {
		const needsLink =
			Boolean(ticket) &&
			(!existingReply.ticketId ||
				existingReply.gmailThreadId !== parsed.gmailThreadId);
		if (needsLink && ticket) {
			await db
				.update(replies)
				.set({
					ticketId: ticket.id,
					gmailThreadId: parsed.gmailThreadId,
					updatedAt: new Date(),
				})
				.where(eq(replies.id, existingReply.id));
			return { status: "exists", emailId: existingReply.id };
		}
		return { status: "skipped" };
	}

	const now = new Date();
	const inserted = await db
		.insert(replies)
		.values({
			ticketId: ticket?.id ?? null,
			gmailThreadId: parsed.gmailThreadId,
			status: "sent",
			gmailMessageId: parsed.gmailMessageId,
			fromEmail: parsed.fromEmail,
			toEmail: parsed.toEmail || ticket?.customerEmail || parsed.fromEmail,
			toRecipients: parsed.toRecipients,
			ccRecipients: parsed.ccRecipients,
			bccRecipients: parsed.bccRecipients,
			subject: parsed.subject,
			bodyText: parsed.bodyText,
			bodyHtml: parsed.bodyHtml,
			draftedBy: "user",
			sentAt: parsed.receivedAt,
			createdAt: parsed.receivedAt,
			updatedAt: now,
		})
		.onConflictDoNothing({ target: replies.gmailMessageId })
		.returning({ id: replies.id });

	if (inserted.length === 0) {
		return { status: "skipped" };
	}

	return {
		status: "ingested",
		replyId: inserted[0].id,
		ticketId: ticket?.id ?? null,
	};
}
