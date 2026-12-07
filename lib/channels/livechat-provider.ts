import crypto from "node:crypto";
import type {
	ChannelMessage,
	ChannelProvider,
	SendMessageRequest,
	SendMessageResult,
} from "./types";

export type LiveChatConfig = {
	widgetToken: string;
	allowedDomains: string[];
};

/**
 * Live chat provider for storefront-embeddable chat widget.
 * Supports real-time visitor → agent communication.
 */
export class LiveChatProvider implements ChannelProvider {
	readonly channelType = "livechat" as const;

	constructor(private config: LiveChatConfig) {}

	verifyWebhook(payload: unknown, signature: string): boolean {
		// For live chat, verify the widget token from the message payload
		try {
			const data = payload as { widgetToken?: string };
			return data.widgetToken === this.config.widgetToken;
		} catch {
			return false;
		}
	}

	parseInboundMessage(payload: unknown): ChannelMessage | null {
		try {
			const data = payload as {
				messageId?: string;
				sessionId?: string;
				visitorId?: string;
				visitorEmail?: string;
				visitorName?: string;
				text?: string;
				timestamp?: number;
				metadata?: Record<string, unknown>;
			};

			if (!data.messageId || !data.sessionId || !data.visitorId || !data.text) {
				return null;
			}

			return {
				externalId: data.messageId,
				externalThreadId: data.sessionId,
				fromIdentifier: data.visitorEmail || data.visitorId,
				fromName: data.visitorName,
				bodyText: data.text,
				receivedAt: new Date(data.timestamp ?? Date.now()),
				metadata: {
					visitorId: data.visitorId,
					sessionId: data.sessionId,
					...data.metadata,
				},
			};
		} catch {
			return null;
		}
	}

	async sendMessage(request: SendMessageRequest): Promise<SendMessageResult> {
		// Live chat messages are sent via WebSocket or long-polling
		// For this implementation, we'll store it and let the client poll
		const messageId = `livechat-${Date.now()}-${crypto.randomBytes(8).toString("hex")}`;

		// In a real implementation, this would:
		// 1. Store the message in a real-time database (Redis)
		// 2. Push to WebSocket connection
		// 3. Or queue for long-polling pickup

		return {
			externalMessageId: messageId,
			externalThreadId: request.threadId,
		};
	}

	getConfigSchema() {
		return {
			widgetToken: {
				type: "string",
				required: true,
				description: "Secret token for widget authentication",
			},
			allowedDomains: {
				type: "array",
				required: true,
				description: "Domains allowed to embed the widget",
			},
		};
	}

	/**
	 * Generate widget embed code for a workspace
	 */
	generateWidgetCode(workspaceId: string, widgetToken: string): string {
		return `
<script>
  (function() {
    window.PuffinChatConfig = {
      workspaceId: '${workspaceId}',
      widgetToken: '${widgetToken}',
      apiUrl: '/api/livechat'
    };
    var script = document.createElement('script');
    script.src = '/widget/livechat.js';
    script.async = true;
    document.head.appendChild(script);
  })();
</script>`.trim();
	}
}

/**
 * Live chat session state (stored in Redis or in-memory for simple cases)
 */
export type LiveChatSession = {
	sessionId: string;
	visitorId: string;
	visitorEmail?: string;
	visitorName?: string;
	startedAt: Date;
	lastActivity: Date;
	metadata: Record<string, unknown>;
};
