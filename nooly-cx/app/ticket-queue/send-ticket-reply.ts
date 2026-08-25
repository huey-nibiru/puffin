"use server";

import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { emails, replies, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import {
	SUPPORT_FROM_EMAIL,
	sendGmailThreadReply,
} from "@/lib/gmail/send-reply";

export type SendTicketReplyResult =
	| { ok: true }
	| { ok: false; error: string };

async function requireSession() {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	return session;
}

export async function sendTicketReply(
	ticketId: string,
	body: string,
): Promise<SendTicketReplyResult> {
	const session = await requireSession();

	const text = body.trim();
	if (!text) {
		return { ok: false, error: "Write a reply before sending." };
	}

	const [ticket] = await db
		.select({
			id: tickets.id,
			status: tickets.status,
			gmailThreadId: tickets.gmailThreadId,
			customerEmail: tickets.customerEmail,
			customerName: tickets.customerName,
			subject: tickets.subject,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}
	if (ticket.status === "spam" || ticket.status === "trash") {
		return { ok: false, error: "This ticket cannot be emailed." };
	}

	const [latestEmail] = await db
		.select({ gmailMessageId: emails.gmailMessageId })
		.from(emails)
		.where(eq(emails.ticketId, ticketId))
		.orderBy(desc(emails.receivedAt))
		.limit(1);

	const inReplyToGmailMessageId =
		latestEmail?.gmailMessageId ??
		(
			await db
				.select({ gmailMessageId: emails.gmailMessageId })
				.from(emails)
				.where(eq(emails.gmailThreadId, ticket.gmailThreadId))
				.orderBy(desc(emails.receivedAt))
				.limit(1)
		)[0]?.gmailMessageId ??
		null;

	const now = new Date();
	const [existingDraft] = await db
		.select({ id: replies.id, actionId: replies.actionId })
		.from(replies)
		.where(and(eq(replies.ticketId, ticketId), eq(replies.status, "draft")))
		.orderBy(desc(replies.updatedAt))
		.limit(1);

	const replyId = existingDraft
		? (
				await db
					.update(replies)
					.set({
						bodyText: text,
						toEmail: ticket.customerEmail,
						subject: ticket.subject,
						updatedAt: now,
					})
					.where(eq(replies.id, existingDraft.id))
					.returning({ id: replies.id })
			)[0].id
		: (
				await db
					.insert(replies)
					.values({
						ticketId,
						status: "draft",
						fromEmail: SUPPORT_FROM_EMAIL,
						toEmail: ticket.customerEmail,
						subject: ticket.subject,
						bodyText: text,
						draftedBy: "user",
					})
					.returning({ id: replies.id })
			)[0].id;

	try {
		const sent = await sendGmailThreadReply({
			threadId: ticket.gmailThreadId,
			inReplyToGmailMessageId,
			toEmail: ticket.customerEmail,
			toName: ticket.customerName,
			subject: ticket.subject,
			bodyText: text,
		});

		await db
			.update(replies)
			.set({
				status: "sent",
				gmailMessageId: sent.gmailMessageId,
				sentAt: now,
				approvedBy: session.user.id,
				failureReason: null,
				updatedAt: now,
			})
			.where(eq(replies.id, replyId));
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to send email";
		await db
			.update(replies)
			.set({
				status: "failed",
				failureReason: message,
				updatedAt: new Date(),
			})
			.where(eq(replies.id, replyId));
		return { ok: false, error: message };
	}

	revalidatePath("/main");
	return { ok: true };
}
