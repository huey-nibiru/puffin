/**
 * LLM provider abstraction for AI features.
 * Supports Anthropic (Claude) with deterministic fake for tests.
 */

import Anthropic from "@anthropic-ai/sdk";

export type LLMProvider = "anthropic" | "fake";

export interface LLMMessage {
	role: "user" | "assistant";
	content: string;
}

export interface LLMResponse {
	content: string;
	usage?: {
		inputTokens: number;
		outputTokens: number;
	};
}

export interface LLMOptions {
	model?: string;
	maxTokens?: number;
	temperature?: number;
	system?: string;
	thinking?: boolean;
}

/**
 * Get the configured LLM provider from environment variables.
 */
export function getProvider(): LLMProvider {
	const provider = process.env.LLM_PROVIDER?.toLowerCase();
	if (provider === "fake") return "fake";
	return "anthropic"; // default
}

/**
 * Generate a completion from the LLM provider.
 */
export async function generateCompletion(
	messages: LLMMessage[],
	options: LLMOptions = {},
): Promise<LLMResponse> {
	const provider = getProvider();

	if (provider === "fake") {
		return generateFakeCompletion(messages, options);
	}

	// Anthropic (Claude)
	const anthropic = new Anthropic({
		apiKey: process.env.ANTHROPIC_API_KEY,
	});

	const response = await anthropic.messages.create({
		model: options.model || "claude-sonnet-5",
		max_tokens: options.maxTokens || 2048,
		temperature: options.temperature,
		system: options.system,
		thinking: options.thinking ? { type: "enabled" } : { type: "disabled" },
		messages: messages.map((msg) => ({
			role: msg.role,
			content: msg.content,
		})),
	});

	const textContent = response.content
		.filter((block): block is Anthropic.TextBlock => block.type === "text")
		.map((block) => block.text)
		.join("\n");

	return {
		content: textContent,
		usage: {
			inputTokens: response.usage.input_tokens,
			outputTokens: response.usage.output_tokens,
		},
	};
}

/**
 * Deterministic fake LLM for tests.
 * Returns predictable responses based on input patterns.
 */
function generateFakeCompletion(
	messages: LLMMessage[],
	options: LLMOptions,
): Promise<LLMResponse> {
	const userMessage = messages.find((m) => m.role === "user")?.content || "";

	let content = "This is a test response.";

	// Pattern matching for common tasks
	if (userMessage.includes("translate") || userMessage.includes("language")) {
		content = "Translated text: Hello, how can I help you today?";
	} else if (
		userMessage.includes("summary") ||
		userMessage.includes("summarize")
	) {
		content =
			"Customer is asking about their order status. Order #1234 was shipped on 2024-01-15.";
	} else if (userMessage.includes("draft") || userMessage.includes("reply")) {
		content =
			"Hi there,\n\nThanks for reaching out. I've looked into your order and it's on the way. You should receive it within 2-3 business days.\n\nBest,\nSupport";
	} else if (userMessage.includes("detect language")) {
		content = "en";
	} else if (userMessage.includes("label") || userMessage.includes("classify")) {
		content = "where-is-my-order, shipping, urgent";
	}

	return Promise.resolve({
		content,
		usage: {
			inputTokens: userMessage.length / 4,
			outputTokens: content.length / 4,
		},
	});
}
