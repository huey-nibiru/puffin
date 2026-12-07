/**
 * Generate and regenerate ticket summaries.
 * Summaries help agents quickly understand ticket context without reading the full thread.
 */

import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { emails, replies, tickets, type Ticket } from "@/db/schema";
import { generateCompletion } from "./provider";
import { emailBodyForTriage } from "../triage/email-body";

/**
 * Generate a comprehensive ticket summary from the thread.
 */
export async function generateTicketSummary(ticketId: string): Promise<string> {
	const [ticket] = await db
		.select()
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) throw new Error(`Ticket ${ticketId} not found`);

	// Get all messages in the thread
	const threadEmails = await db
		.select({
			fromEmail: emails.fromEmail,
			fromName: emails.fromName,
			subject: emails.subject,
			bodyText: emails.bodyText,
			bodyHtml: emails.bodyHtml,
			receivedAt: emails.receivedAt,
		})
		.from(emails)
		.where(eq(emails.ticketId, ticketId))
		.orderBy(asc(emails.receivedAt));

	const threadReplies = await db
		.select({
			fromEmail: replies.fromEmail,
			toEmail: replies.toEmail,
			subject: replies.subject,
			bodyText: replies.bodyText,
			sentAt: replies.sentAt,
			status: replies.status,
		})
		.from(replies)
		.where(and(eq(replies.ticketId, ticketId), eq(replies.status, "sent")))
		.orderBy(asc(replies.sentAt));

	// Combine messages chronologically
	const allMessages = [
		...threadEmails.map((email) => ({
			from: email.fromEmail,
			name: email.fromName,
			content:
				emailBodyForTriage(email.bodyText, email.bodyHtml) ||
				"(no body text)",
			timestamp: email.receivedAt,
			type: "inbound" as const,
		})),
		...threadReplies.map((reply) => ({
			from: reply.fromEmail,
			name: null,
			content: reply.bodyText || "(no body text)",
			timestamp: reply.sentAt,
			type: "outbound" as const,
		})),
	].sort((a, b) => {
		const aTime = a.timestamp ? new Date(a.timestamp).getTime() : 0;
		const bTime = b.timestamp ? new Date(b.timestamp).getTime() : 0;
		return aTime - bTime;
	});

	// Build the conversation text
	const conversationText = allMessages
		.map((msg) => {
			const direction = msg.type === "inbound" ? "CUSTOMER" : "AGENT";
			const time = msg.timestamp
				? new Date(msg.timestamp).toISOString()
				: "unknown";
			return `[${time}] ${direction}: ${msg.content.slice(0, 1000)}`;
		})
		.join("\n\n---\n\n");

	const response = await generateCompletion(
		[
			{
				role: "user",
				content: `Create a concise summary (2-3 sentences) of this support ticket conversation. Focus on:
1. What the customer's issue is
2. What actions have been taken
3. Current status or what's needed next

Ticket category: ${ticket.category || "unknown"}
Customer: ${ticket.customerEmail}

Conversation:
${conversationText || "(no messages)"}`,
			},
		],
		{
			maxTokens: 300,
			temperature: 0.3,
			system:
				"You are a support desk assistant creating brief, factual ticket summaries for agents.",
		},
	);

	return response.content.trim();
}

/**
 * Regenerate summary when new messages arrive on a ticket.
 */
export async function regenerateTicketSummary(
	ticketId: string,
): Promise<Ticket> {
	const summary = await generateTicketSummary(ticketId);

	const [updated] = await db
		.update(tickets)
		.set({
			aiSummary: summary,
			updatedAt: new Date(),
		})
		.where(eq(tickets.id, ticketId))
		.returning();

	if (!updated) throw new Error(`Failed to update ticket ${ticketId}`);
	return updated;
}
