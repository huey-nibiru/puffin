/**
 * Translation services for multi-language support.
 * Detects customer language and translates messages bidirectionally.
 */

import { generateCompletion } from "./provider";

const SUPPORTED_LANGUAGES = {
	en: "English",
	es: "Spanish",
	fr: "French",
	de: "German",
	it: "Italian",
	pt: "Portuguese",
	ja: "Japanese",
	ko: "Korean",
	zh: "Chinese",
	ar: "Arabic",
	ru: "Russian",
	hi: "Hindi",
};

export type LanguageCode = keyof typeof SUPPORTED_LANGUAGES;

/**
 * Detect the language of a text message.
 */
export async function detectLanguage(text: string): Promise<LanguageCode> {
	if (!text?.trim()) return "en";

	const response = await generateCompletion(
		[
			{
				role: "user",
				content: `Detect the language of this text and respond with ONLY the two-letter ISO 639-1 language code (e.g., en, es, fr, de, etc.):

${text.slice(0, 500)}`,
			},
		],
		{
			maxTokens: 10,
			temperature: 0,
		},
	);

	const detected = response.content.trim().toLowerCase().slice(0, 2);
	return (detected in SUPPORTED_LANGUAGES ? detected : "en") as LanguageCode;
}

/**
 * Translate text from one language to another.
 */
export async function translateText(
	text: string,
	targetLanguage: LanguageCode,
	sourceLanguage?: LanguageCode,
): Promise<string> {
	if (!text?.trim()) return text;
	if (targetLanguage === "en" && !sourceLanguage) return text;

	const targetName = SUPPORTED_LANGUAGES[targetLanguage];
	const sourceName = sourceLanguage
		? SUPPORTED_LANGUAGES[sourceLanguage]
		: "the source language";

	const response = await generateCompletion(
		[
			{
				role: "user",
				content: `Translate this text from ${sourceName} to ${targetName}. Return ONLY the translation, no explanations:

${text}`,
			},
		],
		{
			maxTokens: Math.max(500, text.length * 2),
			temperature: 0.3,
		},
	);

	return response.content.trim();
}

/**
 * Translate an incoming customer message to English for agents.
 */
export async function translateIncomingMessage(
	text: string,
	sourceLanguage: LanguageCode,
): Promise<string | null> {
	if (sourceLanguage === "en") return null;
	return translateText(text, "en", sourceLanguage);
}

/**
 * Translate an outgoing agent reply back to the customer's language.
 */
export async function translateOutgoingReply(
	text: string,
	targetLanguage: LanguageCode,
): Promise<string | null> {
	if (targetLanguage === "en") return null;
	return translateText(text, targetLanguage, "en");
}

/**
 * Get a human-readable language name from a code.
 */
export function getLanguageName(code: LanguageCode): string {
	return SUPPORTED_LANGUAGES[code] || code;
}

/**
 * Check if a language code is supported.
 */
export function isLanguageSupported(code: string): code is LanguageCode {
	return code in SUPPORTED_LANGUAGES;
}
