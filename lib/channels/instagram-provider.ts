import crypto from "node:crypto";
import type {
	ChannelMessage,
	ChannelProvider,
	SendMessageRequest,
	SendMessageResult,
} from "./types";

export type InstagramConfig = {
	pageId: string;
	pageAccessToken: string;
	appSecret: string;
};

/**
 * Instagram DM provider using Meta Graph API.
 * Handles Instagram Direct messages and comment threads.
 */
export class InstagramProvider implements ChannelProvider {
	readonly channelType = "instagram" as const;

	constructor(private config: InstagramConfig) {}

	verifyWebhook(payload: unknown, signature: string): boolean {
		if (!this.config.appSecret || !signature) return false;

		try {
			const signatureHeader = signature.replace("sha256=", "");
			const expectedSignature = crypto
				.createHmac("sha256", this.config.appSecret)
				.update(JSON.stringify(payload))
				.digest("hex");

			return crypto.timingSafeEqual(
				Buffer.from(signatureHeader),
				Buffer.from(expectedSignature),
			);
		} catch {
			return false;
		}
	}

	parseInboundMessage(payload: unknown): ChannelMessage | null {
		try {
			const data = payload as {
				entry?: Array<{
					messaging?: Array<{
						sender?: { id?: string };
						recipient?: { id?: string };
						message?: {
							mid?: string;
							text?: string;
							attachments?: unknown[];
						};
						timestamp?: number;
					}>;
				}>;
			};

			const messaging = data.entry?.[0]?.messaging?.[0];
			if (!messaging?.sender?.id || !messaging.message?.mid) return null;

			const message = messaging.message;
			if (!message.text && !message.attachments) return null;

			return {
				externalId: message.mid,
				externalThreadId: messaging.sender.id,
				fromIdentifier: messaging.sender.id,
				bodyText: message.text || "[attachment]",
				receivedAt: new Date(messaging.timestamp ?? Date.now()),
				metadata: {
					recipientId: messaging.recipient?.id,
					hasAttachments: Boolean(message.attachments),
				},
			};
		} catch {
			return null;
		}
	}

	async sendMessage(request: SendMessageRequest): Promise<SendMessageResult> {
		if (!this.config.pageAccessToken) {
			throw new Error("Instagram page access token not configured");
		}

		const response = await fetch(
			`https://graph.facebook.com/v18.0/me/messages`,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					recipient: { id: request.toIdentifier },
					message: { text: request.bodyText },
					access_token: this.config.pageAccessToken,
				}),
			},
		);

		if (!response.ok) {
			const error = await response.text();
			throw new Error(`Instagram API error: ${error}`);
		}

		const result = (await response.json()) as {
			message_id: string;
			recipient_id: string;
		};

		return {
			externalMessageId: result.message_id,
			externalThreadId: result.recipient_id,
		};
	}

	getConfigSchema() {
		return {
			pageId: {
				type: "string",
				required: true,
				description: "Instagram Page ID",
			},
			pageAccessToken: {
				type: "string",
				required: true,
				description: "Page Access Token with instagram_manage_messages permission",
			},
			appSecret: {
				type: "string",
				required: true,
				description: "App Secret for webhook verification",
			},
		};
	}
}
