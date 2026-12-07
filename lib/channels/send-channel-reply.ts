import { db } from "@/db";
import { replies, tickets } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getChannelProvider } from "./registry";
import type { ChannelType } from "./types";

/**
 * Send a reply through the appropriate channel.
 * Routes to Gmail for email, or to the channel provider for other channels.
 */
export async function sendChannelReply(replyId: string): Promise<{
	ok: boolean;
	externalMessageId?: string;
	error?: string;
}> {
	const [reply] = await db
		.select({
			id: replies.id,
			ticketId: replies.ticketId,
			channel: replies.channel,
			externalThreadId: replies.externalThreadId,
			gmailThreadId: replies.gmailThreadId,
			toEmail: replies.toEmail,
			bodyText: replies.bodyText,
			bodyHtml: replies.bodyHtml,
		})
		.from(replies)
		.where(eq(replies.id, replyId))
		.limit(1);

	if (!reply || !reply.ticketId) {
		return { ok: false, error: "Reply not found" };
	}

	const [ticket] = await db
		.select({
			id: tickets.id,
			workspaceId: tickets.workspaceId,
			channel: tickets.channel,
			externalThreadId: tickets.externalThreadId,
		})
		.from(tickets)
		.where(eq(tickets.id, reply.ticketId))
		.limit(1);

	if (!ticket) {
		return { ok: false, error: "Ticket not found" };
	}

	// For email channel, use existing Gmail flow
	if (ticket.channel === "email") {
		const { sendGmailThreadReply } = await import("@/lib/gmail/send-reply");
		try {
			const result = await sendGmailThreadReply({
				threadId: reply.gmailThreadId || ticket.externalThreadId || "",
				inReplyToGmailMessageId: null,
				toEmail: reply.toEmail,
				toName: null,
				subject: null,
				bodyText: reply.bodyText || "",
				bodyHtml: reply.bodyHtml || undefined,
				attachments: [],
			});
			return { ok: true, externalMessageId: result.gmailMessageId };
		} catch (error) {
			return {
				ok: false,
				error: error instanceof Error ? error.message : "Failed to send email",
			};
		}
	}

	// For other channels, use channel provider
	const provider = await getChannelProvider(ticket.workspaceId, ticket.channel);

	try {
		const result = await provider.sendMessage({
			threadId: ticket.externalThreadId || "",
			toIdentifier: reply.toEmail, // Contains phone/social ID for non-email
			bodyText: reply.bodyText || "",
			bodyHtml: reply.bodyHtml || undefined,
		});

		return { ok: true, externalMessageId: result.externalMessageId };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "Failed to send message",
		};
	}
}

/**
 * Update reply status after sending through channel.
 */
export async function markReplySent(
	replyId: string,
	externalMessageId: string,
): Promise<void> {
	await db
		.update(replies)
		.set({
			status: "sent",
			gmailMessageId: externalMessageId,
			sentAt: new Date(),
			updatedAt: new Date(),
		})
		.where(eq(replies.id, replyId));
}

/**
 * Update reply status on failure.
 */
export async function markReplyFailed(
	replyId: string,
	error: string,
): Promise<void> {
	await db
		.update(replies)
		.set({
			status: "failed",
			failureReason: error,
			updatedAt: new Date(),
		})
		.where(eq(replies.id, replyId));
}
