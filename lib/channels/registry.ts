import type { ChannelConfig, ChannelProvider, ChannelType } from "./types";
import { FakeChannelProvider } from "./fake-provider";
import { WhatsAppProvider, type WhatsAppConfig } from "./whatsapp-provider";
import { InstagramProvider, type InstagramConfig } from "./instagram-provider";
import { FacebookProvider, type FacebookConfig } from "./facebook-provider";
import { LiveChatProvider, type LiveChatConfig } from "./livechat-provider";

/**
 * Create a channel provider instance based on configuration.
 * Returns FakeChannelProvider when USE_FAKE_CHANNELS=true or credentials missing.
 */
export function createChannelProvider(
	channelType: ChannelType,
	config: ChannelConfig,
): ChannelProvider {
	const useFake =
		process.env.USE_FAKE_CHANNELS === "true" || process.env.LLM_PROVIDER === "fake";

	if (useFake || !config.enabled) {
		return new FakeChannelProvider(channelType);
	}

	switch (channelType) {
		case "email":
			throw new Error("Email channel should use Gmail provider, not channel registry");

		case "whatsapp": {
			const whatsappConfig = config.config as Partial<WhatsAppConfig>;
			if (
				!whatsappConfig.provider ||
				(!whatsappConfig.accountSid && !whatsappConfig.phoneNumberId)
			) {
				return new FakeChannelProvider(channelType);
			}
			return new WhatsAppProvider(whatsappConfig as WhatsAppConfig);
		}

		case "instagram": {
			const instaConfig = config.config as Partial<InstagramConfig>;
			if (!instaConfig.pageId || !instaConfig.pageAccessToken) {
				return new FakeChannelProvider(channelType);
			}
			return new InstagramProvider(instaConfig as InstagramConfig);
		}

		case "facebook": {
			const fbConfig = config.config as Partial<FacebookConfig>;
			if (!fbConfig.pageId || !fbConfig.pageAccessToken) {
				return new FakeChannelProvider(channelType);
			}
			return new FacebookProvider(fbConfig as FacebookConfig);
		}

		case "livechat": {
			const chatConfig = config.config as Partial<LiveChatConfig>;
			if (!chatConfig.widgetToken) {
				return new FakeChannelProvider(channelType);
			}
			return new LiveChatProvider(chatConfig as LiveChatConfig);
		}

		default:
			throw new Error(`Unknown channel type: ${channelType}`);
	}
}

/**
 * Get channel provider for a workspace.
 * Loads configuration from database and creates the appropriate provider.
 */
export async function getChannelProvider(
	workspaceId: string,
	channelType: ChannelType,
): Promise<ChannelProvider> {
	const { db } = await import("@/db");
	const { channelConfigs } = await import("@/db/schema");
	const { eq, and } = await import("drizzle-orm");

	const [channelConfig] = await db
		.select()
		.from(channelConfigs)
		.where(
			and(
				eq(channelConfigs.workspaceId, workspaceId),
				eq(channelConfigs.channel, channelType),
			),
		)
		.limit(1);

	if (!channelConfig) {
		return new FakeChannelProvider(channelType);
	}

	return createChannelProvider(channelType, {
		enabled: channelConfig.enabled,
		config: channelConfig.config as Record<string, unknown>,
	});
}
