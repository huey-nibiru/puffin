import crypto from "node:crypto";
import type {
	ChannelMessage,
	ChannelProvider,
	SendMessageRequest,
	SendMessageResult,
} from "./types";

export type WhatsAppConfig = {
	provider: "twilio" | "cloud-api";
	// Twilio
	accountSid?: string;
	authToken?: string;
	phoneNumber?: string;
	// WhatsApp Cloud API
	phoneNumberId?: string;
	accessToken?: string;
	webhookVerifyToken?: string;
};

/**
 * WhatsApp provider using Twilio or WhatsApp Cloud API.
 * Supports inbound messages via webhook and outbound via REST API.
 */
export class WhatsAppProvider implements ChannelProvider {
	readonly channelType = "whatsapp" as const;

	constructor(private config: WhatsAppConfig) {}

	verifyWebhook(payload: unknown, signature: string): boolean {
		if (this.config.provider === "twilio") {
			return this.verifyTwilioSignature(payload, signature);
		}
		return this.verifyCloudApiToken(payload);
	}

	parseInboundMessage(payload: unknown): ChannelMessage | null {
		if (this.config.provider === "twilio") {
			return this.parseTwilioMessage(payload);
		}
		return this.parseCloudApiMessage(payload);
	}

	async sendMessage(request: SendMessageRequest): Promise<SendMessageResult> {
		if (this.config.provider === "twilio") {
			return this.sendTwilioMessage(request);
		}
		return this.sendCloudApiMessage(request);
	}

	getConfigSchema() {
		return {
			provider: {
				type: "select",
				required: true,
				description: "WhatsApp provider (twilio or cloud-api)",
			},
			accountSid: {
				type: "string",
				required: false,
				description: "Twilio Account SID (for Twilio provider)",
			},
			authToken: {
				type: "string",
				required: false,
				description: "Twilio Auth Token (for Twilio provider)",
			},
			phoneNumber: {
				type: "string",
				required: false,
				description: "WhatsApp phone number with country code (for Twilio)",
			},
			phoneNumberId: {
				type: "string",
				required: false,
				description: "Phone Number ID (for Cloud API)",
			},
			accessToken: {
				type: "string",
				required: false,
				description: "Access Token (for Cloud API)",
			},
			webhookVerifyToken: {
				type: "string",
				required: false,
				description: "Webhook Verify Token (for Cloud API)",
			},
		};
	}

	// Twilio implementation
	private verifyTwilioSignature(payload: unknown, signature: string): boolean {
		if (!this.config.authToken) return false;

		try {
			const data = payload as Record<string, string>;
			const url = data._webhookUrl || "";
			const params = Object.keys(data)
				.filter((key) => !key.startsWith("_"))
				.sort()
				.map((key) => `${key}${data[key]}`)
				.join("");

			const expectedSignature = crypto
				.createHmac("sha1", this.config.authToken)
				.update(url + params)
				.digest("base64");

			return signature === expectedSignature;
		} catch {
			return false;
		}
	}

	private parseTwilioMessage(payload: unknown): ChannelMessage | null {
		try {
			const data = payload as {
				MessageSid?: string;
				From?: string;
				To?: string;
				Body?: string;
				ProfileName?: string;
			};

			if (!data.MessageSid || !data.From || !data.Body) return null;

			return {
				externalId: data.MessageSid,
				externalThreadId: data.From, // Use sender's WhatsApp ID as thread
				fromIdentifier: data.From,
				fromName: data.ProfileName,
				bodyText: data.Body,
				receivedAt: new Date(),
				metadata: {
					to: data.To,
					provider: "twilio",
				},
			};
		} catch {
			return null;
		}
	}

	private async sendTwilioMessage(
		request: SendMessageRequest,
	): Promise<SendMessageResult> {
		if (!this.config.accountSid || !this.config.authToken || !this.config.phoneNumber) {
			throw new Error("Twilio credentials not configured");
		}

		const auth = Buffer.from(
			`${this.config.accountSid}:${this.config.authToken}`,
		).toString("base64");

		const body = new URLSearchParams({
			From: `whatsapp:${this.config.phoneNumber}`,
			To: `whatsapp:${request.toIdentifier}`,
			Body: request.bodyText,
		});

		const response = await fetch(
			`https://api.twilio.com/2010-04-01/Accounts/${this.config.accountSid}/Messages.json`,
			{
				method: "POST",
				headers: {
					Authorization: `Basic ${auth}`,
					"Content-Type": "application/x-www-form-urlencoded",
				},
				body: body.toString(),
			},
		);

		if (!response.ok) {
			const error = await response.text();
			throw new Error(`Twilio API error: ${error}`);
		}

		const result = (await response.json()) as { sid: string };
		return {
			externalMessageId: result.sid,
			externalThreadId: request.threadId,
		};
	}

	// WhatsApp Cloud API implementation
	private verifyCloudApiToken(payload: unknown): boolean {
		try {
			const data = payload as {
				hub?: { mode?: string; verify_token?: string };
			};
			return (
				data.hub?.mode === "subscribe" &&
				data.hub?.verify_token === this.config.webhookVerifyToken
			);
		} catch {
			return false;
		}
	}

	private parseCloudApiMessage(payload: unknown): ChannelMessage | null {
		try {
			const data = payload as {
				entry?: Array<{
					changes?: Array<{
						value?: {
							messages?: Array<{
								id?: string;
								from?: string;
								text?: { body?: string };
								timestamp?: string;
							}>;
							contacts?: Array<{
								profile?: { name?: string };
								wa_id?: string;
							}>;
						};
					}>;
				}>;
			};

			const message = data.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
			const contact = data.entry?.[0]?.changes?.[0]?.value?.contacts?.[0];

			if (!message?.id || !message.from || !message.text?.body) return null;

			return {
				externalId: message.id,
				externalThreadId: message.from,
				fromIdentifier: message.from,
				fromName: contact?.profile?.name,
				bodyText: message.text.body,
				receivedAt: new Date(Number(message.timestamp) * 1000),
				metadata: {
					provider: "cloud-api",
				},
			};
		} catch {
			return null;
		}
	}

	private async sendCloudApiMessage(
		request: SendMessageRequest,
	): Promise<SendMessageResult> {
		if (!this.config.phoneNumberId || !this.config.accessToken) {
			throw new Error("WhatsApp Cloud API credentials not configured");
		}

		const response = await fetch(
			`https://graph.facebook.com/v18.0/${this.config.phoneNumberId}/messages`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${this.config.accessToken}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					messaging_product: "whatsapp",
					to: request.toIdentifier,
					text: { body: request.bodyText },
				}),
			},
		);

		if (!response.ok) {
			const error = await response.text();
			throw new Error(`WhatsApp Cloud API error: ${error}`);
		}

		const result = (await response.json()) as {
			messages: Array<{ id: string }>;
		};

		return {
			externalMessageId: result.messages[0].id,
			externalThreadId: request.threadId,
		};
	}
}
