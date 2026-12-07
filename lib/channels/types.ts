export type ChannelType = "email" | "livechat" | "whatsapp" | "instagram" | "facebook";

export type ChannelMessage = {
	externalId: string;
	externalThreadId: string;
	fromIdentifier: string;
	fromName?: string;
	bodyText: string;
	bodyHtml?: string;
	receivedAt: Date;
	metadata?: Record<string, unknown>;
};

export type SendMessageRequest = {
	threadId: string;
	toIdentifier: string;
	bodyText: string;
	bodyHtml?: string;
	attachments?: Array<{
		filename: string;
		contentType: string;
		body: Buffer;
	}>;
};

export type SendMessageResult = {
	externalMessageId: string;
	externalThreadId: string;
};

export type ChannelConfig = {
	enabled: boolean;
	config: Record<string, unknown>;
};

/**
 * Base interface for all channel providers.
 * Each channel (WhatsApp, Instagram, Facebook, LiveChat) implements this.
 */
export interface ChannelProvider {
	/**
	 * Channel type identifier
	 */
	readonly channelType: ChannelType;

	/**
	 * Verify webhook signature/token for inbound messages
	 */
	verifyWebhook(payload: unknown, signature: string): boolean;

	/**
	 * Parse incoming webhook payload into standard message format
	 */
	parseInboundMessage(payload: unknown): ChannelMessage | null;

	/**
	 * Send a message through this channel
	 */
	sendMessage(request: SendMessageRequest): Promise<SendMessageResult>;

	/**
	 * Get provider-specific configuration requirements
	 */
	getConfigSchema(): Record<string, { type: string; required: boolean; description: string }>;
}
