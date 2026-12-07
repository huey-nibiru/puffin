import type {
	ChannelMessage,
	ChannelProvider,
	ChannelType,
	SendMessageRequest,
	SendMessageResult,
} from "./types";

/**
 * Fake channel provider for testing and local development.
 * No real credentials required - everything is deterministic.
 */
export class FakeChannelProvider implements ChannelProvider {
	constructor(public readonly channelType: ChannelType) {}

	verifyWebhook(payload: unknown, signature: string): boolean {
		// Accept any signature in fake mode
		return signature === "fake-signature" || signature.startsWith("fake-");
	}

	parseInboundMessage(payload: unknown): ChannelMessage | null {
		if (!payload || typeof payload !== "object") return null;

		const data = payload as {
			externalId?: string;
			externalThreadId?: string;
			from?: string;
			fromName?: string;
			text?: string;
			timestamp?: number;
		};

		if (!data.externalId || !data.externalThreadId || !data.from || !data.text) {
			return null;
		}

		return {
			externalId: data.externalId,
			externalThreadId: data.externalThreadId,
			fromIdentifier: data.from,
			fromName: data.fromName,
			bodyText: data.text,
			receivedAt: new Date(data.timestamp ?? Date.now()),
			metadata: { fake: true },
		};
	}

	async sendMessage(request: SendMessageRequest): Promise<SendMessageResult> {
		// Simulate network delay
		await new Promise((resolve) => setTimeout(resolve, 10));

		return {
			externalMessageId: `fake-msg-${Date.now()}-${Math.random().toString(36).substring(7)}`,
			externalThreadId: request.threadId,
		};
	}

	getConfigSchema() {
		return {
			enabled: {
				type: "boolean",
				required: true,
				description: "Enable fake provider (always works)",
			},
		};
	}
}

/**
 * Create fake inbound message payload for testing
 */
export function createFakeInboundMessage(opts: {
	channel: ChannelType;
	from: string;
	fromName?: string;
	text: string;
	threadId?: string;
}): {
	payload: unknown;
	signature: string;
} {
	const threadId = opts.threadId ?? `fake-thread-${Date.now()}`;
	return {
		payload: {
			externalId: `fake-msg-${Date.now()}-${Math.random().toString(36).substring(7)}`,
			externalThreadId: threadId,
			from: opts.from,
			fromName: opts.fromName,
			text: opts.text,
			timestamp: Date.now(),
		},
		signature: "fake-signature",
	};
}
