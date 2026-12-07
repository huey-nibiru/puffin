import { db } from "@/db";
import { messages, tickets } from "@/db/schema";
import { eq } from "drizzle-orm";
import { classifyEmail } from "./classify-email";
import { generateTicketSummary } from "@/lib/ai/ticket-summary";
import { detectLanguage } from "@/lib/ai/translation";
import { generateTicketLabels } from "@/lib/ai/labels";

/**
 * Classify and enrich a message with AI analysis.
 * Similar to email triage but works with unified messages table.
 */
export async function classifyAndPromoteMessage(
	ticketId: string,
	messageId: string,
): Promise<void> {
	const [message] = await db
		.select()
		.from(messages)
		.where(eq(messages.id, messageId))
		.limit(1);

	if (!message || !message.bodyText) return;

	const [ticket] = await db
		.select()
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) return;

	// Detect language
	const language = await detectLanguage(message.bodyText);

	// Classify category
	// Use the email classification function which works with text
	const classification = await classifyEmail(messageId);
	const category = classification.category ?? "general_inquiry";

	// Generate summary
	const summary = await generateTicketSummary({
		customerMessage: message.bodyText,
		category: category,
		orderContext: null,
	});

	// Generate labels
	const labels = await generateTicketLabels({
		message: message.bodyText,
		category: category,
	});

	// Update ticket with AI analysis
	await db
		.update(tickets)
		.set({
			category: category.category,
			aiSummary: summary,
			aiCategoryConfidence: category.confidence?.toString() ?? null,
			detectedLanguage: language,
			labels,
			updatedAt: new Date(),
		})
		.where(eq(tickets.id, ticketId));

	// Mark message as classified
	await db
		.update(messages)
		.set({
			classificationStatus: "linked_to_ticket",
			detectedLanguage: language,
			updatedAt: new Date(),
		})
		.where(eq(messages.id, messageId));
}
