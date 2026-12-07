import { db } from "@/db";
import { messages, tickets, type NewMessage, type NewTicket } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import type { ChannelMessage, ChannelType } from "./types";

/**
 * Ingest a message from any channel into the unified messages table.
 * Returns the created message ID and whether a new ticket was created.
 */
export async function ingestChannelMessage(
	workspaceId: string,
	channelType: ChannelType,
	message: ChannelMessage,
): Promise<{ messageId: string; ticketId: string | null; isNewTicket: boolean }> {
	// Check if message already exists (deduplication)
	const [existing] = await db
		.select({ id: messages.id, ticketId: messages.ticketId })
		.from(messages)
		.where(
			and(
				eq(messages.workspaceId, workspaceId),
				eq(messages.channel, channelType),
				eq(messages.externalId, message.externalId),
			),
		)
		.limit(1);

	if (existing) {
		return {
			messageId: existing.id,
			ticketId: existing.ticketId,
			isNewTicket: false,
		};
	}

	// Extract email from identifier (for WhatsApp/etc that might include phone)
	const customerEmail = extractEmail(message.fromIdentifier);

	// Check if there's an existing ticket for this thread
	const [existingTicket] = await db
		.select({ id: tickets.id })
		.from(tickets)
		.where(
			and(
				eq(tickets.workspaceId, workspaceId),
				eq(tickets.channel, channelType),
				eq(tickets.externalThreadId, message.externalThreadId),
			),
		)
		.limit(1);

	let ticketId: string | null = existingTicket?.id ?? null;
	let isNewTicket = false;

	// Create new ticket if this is the first message in the thread
	if (!ticketId) {
		const newTicket: NewTicket = {
			workspaceId,
			channel: channelType,
			externalThreadId: message.externalThreadId,
			gmailThreadId: null,
			customerEmail,
			customerName: message.fromName ?? null,
			message: message.bodyText,
			openedAt: message.receivedAt,
			status: "open",
			priority: "normal",
		};

		const [createdTicket] = await db.insert(tickets).values(newTicket).returning({ id: tickets.id });
		ticketId = createdTicket.id;
		isNewTicket = true;
	}

	// Insert the message
	const newMessage: NewMessage = {
		workspaceId,
		channel: channelType,
		externalId: message.externalId,
		externalThreadId: message.externalThreadId,
		fromIdentifier: message.fromIdentifier,
		fromName: message.fromName ?? null,
		toIdentifier: null,
		bodyText: message.bodyText,
		bodyHtml: message.bodyHtml ?? null,
		metadata: message.metadata,
		receivedAt: message.receivedAt,
		ticketId,
		classificationStatus: "unclassified",
	};

	const [createdMessage] = await db
		.insert(messages)
		.values(newMessage)
		.returning({ id: messages.id });

	// If new ticket, trigger triage/classification
	if (isNewTicket && ticketId) {
		// Queue for async triage
		void scheduleMessageTriage(ticketId, createdMessage.id);
	}

	return {
		messageId: createdMessage.id,
		ticketId,
		isNewTicket,
	};
}

/**
 * Extract email address from identifier.
 * For phone numbers, return normalized identifier.
 * For emails, return the email.
 */
function extractEmail(identifier: string): string {
	// WhatsApp phone numbers come as "whatsapp:+1234567890"
	const cleanIdentifier = identifier.replace(/^(whatsapp:|instagram:|facebook:)/, "");

	// Check if it's an email
	if (cleanIdentifier.includes("@")) {
		return cleanIdentifier.toLowerCase().trim();
	}

	// For phone/social IDs, generate a synthetic email
	const sanitized = cleanIdentifier.replace(/[^a-zA-Z0-9]/g, "");
	return `${sanitized}@external.message`;
}

/**
 * Schedule message triage/classification.
 * In a production system, this would queue to a background job.
 */
async function scheduleMessageTriage(ticketId: string, messageId: string): Promise<void> {
	// For now, trigger immediately
	// In production, use a queue like BullMQ or Inngest
	try {
		const { classifyAndPromoteMessage } = await import("@/lib/triage/classify-message");
		await classifyAndPromoteMessage(ticketId, messageId);
	} catch (error) {
		console.error("Failed to triage message:", error);
	}
}
