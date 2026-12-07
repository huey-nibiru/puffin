/**
 * Send reply with automatic translation if needed.
 * Translates agent's English reply to customer's detected language.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import {
	translateOutgoingReply,
	type LanguageCode,
} from "@/lib/ai/translation";

export interface TranslatedReply {
	originalText: string;
	translatedText: string | null;
	targetLanguage: LanguageCode | null;
}

/**
 * Prepare a reply for sending with translation if the customer's language is not English.
 */
export async function prepareReplyWithTranslation(
	ticketId: string | null,
	bodyText: string,
): Promise<TranslatedReply> {
	if (!ticketId) {
		return {
			originalText: bodyText,
			translatedText: null,
			targetLanguage: null,
		};
	}

	// Get the ticket's detected language
	const [ticket] = await db
		.select({ detectedLanguage: tickets.detectedLanguage })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket?.detectedLanguage || ticket.detectedLanguage === "en") {
		return {
			originalText: bodyText,
			translatedText: null,
			targetLanguage: null,
		};
	}

	try {
		const translated = await translateOutgoingReply(
			bodyText,
			ticket.detectedLanguage as LanguageCode,
		);

		return {
			originalText: bodyText,
			translatedText: translated,
			targetLanguage: ticket.detectedLanguage as LanguageCode,
		};
	} catch (err) {
		console.error("[translation] Failed to translate outgoing reply:", err);
		// Fall back to sending in English
		return {
			originalText: bodyText,
			translatedText: null,
			targetLanguage: null,
		};
	}
}
