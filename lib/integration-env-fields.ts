export type IntegrationEnvGroup =
	| "Klaviyo"
	| "Recharge"
	| "Slack"
	| "TikTok Shop"
	| "Meta"
	| "Google"
	| "Gmail"
	| "TikTok"
	| "Facebook & Instagram"
	| "Faire"
	| "Point of Sale"
	| "Shop"
	| "Shopify";

export type IntegrationEnvField = {
	group: IntegrationEnvGroup;
	key: string;
	label: string;
	hint: string;
};

/** Tokens the Integrations page reads. Settings values override the server environment. */
export const INTEGRATION_ENV_FIELDS: IntegrationEnvField[] = [
	{
		group: "Klaviyo",
		key: "KLAVIYO_API_KEY",
		label: "Private API key",
		hint: "Klaviyo private API key for campaign and flow replies.",
	},
	{
		group: "Recharge",
		key: "RECHARGE_API_KEY",
		label: "API key",
		hint: "Looks up and changes subscriptions.",
	},
	{
		group: "Recharge",
		key: "RECHARGE_API_TOKEN",
		label: "API token",
		hint: "Optional alias used when the API key is empty.",
	},
	{
		group: "Recharge",
		key: "RECHARGE_API_SECRET",
		label: "API secret",
		hint: "Optional Recharge secret stored with the other credentials.",
	},
	{
		group: "Slack",
		key: "SLACK_BOT_TOKEN",
		label: "Bot access token",
		hint: "xoxb-… Posts and lists channels for the workspace.",
	},
	{
		group: "TikTok Shop",
		key: "TIKTOK_SHOP_ACCESS_TOKEN",
		label: "Access token",
		hint: "Access token for TikTok Shop buyer messages.",
	},
	{
		group: "Meta",
		key: "META_ACCESS_TOKEN",
		label: "Access token",
		hint: "Access token for Facebook and Instagram messages.",
	},
	{
		group: "Google",
		key: "GOOGLE_ACCESS_TOKEN",
		label: "Access token",
		hint: "Access token for Google and YouTube.",
	},
	{
		group: "Gmail",
		key: "GOOGLE_GMAIL_REFRESH_TOKEN",
		label: "Refresh token",
		hint: "Issued by Connect Gmail. Not pasted here.",
	},
	{
		group: "TikTok",
		key: "TIKTOK_ACCESS_TOKEN",
		label: "Access token",
		hint: "Access token for the TikTok sales channel.",
	},
	{
		group: "Facebook & Instagram",
		key: "FACEBOOK_INSTAGRAM_ACCESS_TOKEN",
		label: "Access token",
		hint: "Access token for the Facebook & Instagram sales channel.",
	},
	{
		group: "Faire",
		key: "FAIRE_ACCESS_TOKEN",
		label: "Access token",
		hint: "Faire API access token.",
	},
	{
		group: "Point of Sale",
		key: "SHOPIFY_POS_ACCESS_TOKEN",
		label: "Access token",
		hint: "Access token for Shopify Point of Sale.",
	},
	{
		group: "Shop",
		key: "SHOP_CHANNEL_ACCESS_TOKEN",
		label: "Access token",
		hint: "Access token for the Shop channel.",
	},
];

const FIELD_KEYS = new Set(INTEGRATION_ENV_FIELDS.map((field) => field.key));
const DYNAMIC_SHOPIFY_ACCESS_TOKEN =
	/^SHOPIFY_[A-Z0-9][A-Z0-9_]{0,40}_ACCESS_TOKEN$/;

function isDynamicShopifyAccessToken(key: string): boolean {
	return key.length <= 64 && DYNAMIC_SHOPIFY_ACCESS_TOKEN.test(key);
}

/** Stable env key for a Shopify app handle that does not have its own field yet. */
export function shopifyHandleAccessTokenKey(handle: string): string | null {
	const slug = handle
		.toUpperCase()
		.replace(/[^A-Z0-9]+/g, "_")
		.replace(/^_|_$/g, "");
	if (!slug) return null;
	const max = 64 - "SHOPIFY_".length - "_ACCESS_TOKEN".length;
	const trimmed = slug.slice(0, max).replace(/_+$/g, "");
	if (!trimmed) return null;
	const key = `SHOPIFY_${trimmed}_ACCESS_TOKEN`;
	return isDynamicShopifyAccessToken(key) || FIELD_KEYS.has(key) ? key : null;
}

function dynamicShopifyField(key: string): IntegrationEnvField | null {
	if (!isDynamicShopifyAccessToken(key) || FIELD_KEYS.has(key)) return null;
	return {
		group: "Shopify",
		key,
		label: "Access token",
		hint: "Access token for this Shopify app.",
	};
}

export function integrationEnvField(key: string): IntegrationEnvField | null {
	return (
		INTEGRATION_ENV_FIELDS.find((field) => field.key === key) ??
		dynamicShopifyField(key)
	);
}

export function isIntegrationEnvKey(value: string): boolean {
	return FIELD_KEYS.has(value) || isDynamicShopifyAccessToken(value);
}
