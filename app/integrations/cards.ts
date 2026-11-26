import type { IntegrationEnvPresence } from "@/lib/integration-env";
import {
	integrationEnvField,
	shopifyHandleAccessTokenKey,
	type IntegrationEnvField,
} from "@/lib/integration-env-fields";
import {
	isDefaultShopifyStoreApp,
	type ShopifyStoreApp,
} from "@/lib/shopify/store-app";
import { INTEGRATIONS, type IntegrationOption } from "./catalog";

const EMPTY_PRESENCE: IntegrationEnvPresence = {
	stored: false,
	fromEnv: false,
	configured: false,
};

const CATALOG_KEYS: Record<string, string> = {
	klaviyo: "KLAVIYO_API_KEY",
	recharge: "RECHARGE_API_KEY",
	slack: "SLACK_BOT_TOKEN",
	gmail: "GOOGLE_GMAIL_REFRESH_TOKEN",
	tiktok: "TIKTOK_SHOP_ACCESS_TOKEN",
	meta: "META_ACCESS_TOKEN",
	google: "GOOGLE_ACCESS_TOKEN",
};

const CATALOG_TITLES: Record<string, string> = {
	tiktok: "TikTok Shop",
};

export type SlackCardState = {
	oauthConnected: boolean;
	teamName: string | null;
	oauthReady: boolean;
};

export type GmailCardState = {
	connected: boolean;
	stored: boolean;
	mailbox: string;
	canReconnect: boolean;
};

export type IntegrationCredential = {
	key: string;
	label: string;
	hint: string;
};

export type IntegrationCardModel = {
	id: string;
	title: string;
	subtitle: string;
	searchText: string;
	iconUrl: string | null;
	markId: string | null;
	connected: boolean;
	credentialStored: boolean;
	/** Still connected after the stored primary credential is removed. */
	remainsConnected: boolean;
	credential: IntegrationCredential;
	statusNote: string | null;
	slack: {
		oauthConnected: boolean;
		tokenStored: boolean;
		tokenConfigured: boolean;
		teamName: string | null;
		oauthReady: boolean;
	} | null;
	gmail: GmailCardState | null;
};

type ShopifyMatch = {
	field: IntegrationEnvField;
	mergeCatalogId: string | null;
	title: string;
	subtitle: string;
	searchExtra: string;
};

function fieldByKey(key: string): IntegrationEnvField {
	const field = integrationEnvField(key);
	if (!field) throw new Error(`Missing integration field ${key}`);
	return field;
}

function presenceOf(
	presence: Record<string, IntegrationEnvPresence>,
	key: string,
): IntegrationEnvPresence {
	return presence[key] ?? EMPTY_PRESENCE;
}

function catalogById(id: string): IntegrationOption | undefined {
	return INTEGRATIONS.find((item) => item.id === id);
}

/** Google & YouTube folds into the Google card. TikTok ads stays separate from TikTok Shop. */
export function matchShopifyApp(app: ShopifyStoreApp): ShopifyMatch | null {
	if (isDefaultShopifyStoreApp(app.handle)) return null;
	const handle = app.handle.trim().toLowerCase();

	if (
		handle === "google" ||
		handle.startsWith("google-") ||
		handle.startsWith("google_")
	) {
		return {
			field: fieldByKey("GOOGLE_ACCESS_TOKEN"),
			mergeCatalogId: "google",
			title: app.title,
			subtitle: catalogById("google")?.description ?? "Google and YouTube",
			searchExtra: `${app.handle} google`,
		};
	}

	if (handle.startsWith("tiktok")) {
		const ads = handle.includes("ads");
		return {
			field: fieldByKey("TIKTOK_ACCESS_TOKEN"),
			mergeCatalogId: null,
			title: app.title,
			subtitle: ads ? "TikTok ads" : app.handle,
			searchExtra: app.handle,
		};
	}

	if (
		handle.startsWith("facebook") ||
		handle.startsWith("instagram") ||
		handle.startsWith("meta")
	) {
		return {
			field: fieldByKey("FACEBOOK_INSTAGRAM_ACCESS_TOKEN"),
			mergeCatalogId: null,
			title: app.title,
			subtitle: app.handle,
			searchExtra: app.handle,
		};
	}

	if (handle.startsWith("faire")) {
		return {
			field: fieldByKey("FAIRE_ACCESS_TOKEN"),
			mergeCatalogId: null,
			title: app.title,
			subtitle: app.handle,
			searchExtra: app.handle,
		};
	}

	if (
		handle === "pos" ||
		handle.startsWith("point-of-sale") ||
		handle.startsWith("point_of_sale")
	) {
		return {
			field: fieldByKey("SHOPIFY_POS_ACCESS_TOKEN"),
			mergeCatalogId: null,
			title: app.title,
			subtitle: app.handle,
			searchExtra: app.handle,
		};
	}

	if (handle === "shop" || /^shop-\d+$/.test(handle)) {
		return {
			field: fieldByKey("SHOP_CHANNEL_ACCESS_TOKEN"),
			mergeCatalogId: null,
			title: app.title,
			subtitle: app.handle,
			searchExtra: app.handle,
		};
	}

	const key = shopifyHandleAccessTokenKey(handle);
	if (!key) return null;
	return {
		field: fieldByKey(key),
		mergeCatalogId: null,
		title: app.title,
		subtitle: app.handle,
		searchExtra: app.handle,
	};
}

export function credentialKeysFor(apps: readonly ShopifyStoreApp[]): string[] {
	const keys = new Set<string>([
		...Object.values(CATALOG_KEYS),
		"RECHARGE_API_TOKEN",
	]);
	for (const app of apps) {
		const match = matchShopifyApp(app);
		if (match) keys.add(match.field.key);
	}
	return [...keys];
}

function credentialOf(field: IntegrationEnvField): IntegrationCredential {
	return { key: field.key, label: field.label, hint: field.hint };
}

function noteFor(
	connected: boolean,
	stored: boolean,
	aliasNote: string | null,
): string | null {
	if (aliasNote) return aliasNote;
	if (!connected) return null;
	if (stored) return "A credential is already saved.";
	return "A credential is set on the server.";
}

export function buildIntegrationCards(input: {
	apps: readonly ShopifyStoreApp[];
	presence: Record<string, IntegrationEnvPresence>;
	slack: SlackCardState;
	gmailCanReconnect: boolean;
	gmailMailbox?: string | null;
}): IntegrationCardModel[] {
	const cards: IntegrationCardModel[] = [];
	const seen = new Set<string>();

	for (const app of input.apps) {
		const match = matchShopifyApp(app);
		if (!match) continue;
		const id = match.mergeCatalogId ?? app.id;
		if (seen.has(id)) continue;
		seen.add(id);
		const current = presenceOf(input.presence, match.field.key);
		const catalog = match.mergeCatalogId
			? catalogById(match.mergeCatalogId)
			: undefined;
		cards.push({
			id,
			title: match.title,
			subtitle: match.subtitle,
			searchText: [
				match.title,
				match.subtitle,
				match.searchExtra,
				catalog?.name,
			]
				.filter(Boolean)
				.join(" ")
				.toLowerCase(),
			iconUrl: app.iconUrl,
			markId: match.mergeCatalogId,
			connected: current.configured,
			credentialStored: current.stored,
			remainsConnected: current.fromEnv,
			credential: credentialOf(match.field),
			statusNote: noteFor(current.configured, current.stored, null),
			slack: null,
			gmail: null,
		});
	}

	for (const item of INTEGRATIONS) {
		if (seen.has(item.id)) continue;
		seen.add(item.id);
		const key = CATALOG_KEYS[item.id];
		if (!key) continue;
		const field = fieldByKey(key);
		const current = presenceOf(input.presence, key);
		const title = CATALOG_TITLES[item.id] ?? item.name;
		const subtitle =
			item.id === "slack" && input.slack.teamName
				? input.slack.teamName
				: item.description;

		if (item.id === "slack") {
			const token = current;
			const connected = input.slack.oauthConnected || token.configured;
			cards.push({
				id: item.id,
				title,
				subtitle,
				searchText: [title, item.name, item.description, input.slack.teamName]
					.filter(Boolean)
					.join(" ")
					.toLowerCase(),
				iconUrl: null,
				markId: item.id,
				connected,
				credentialStored: token.stored,
				remainsConnected: input.slack.oauthConnected || token.fromEnv,
				credential: credentialOf(field),
				statusNote: null,
				slack: {
					oauthConnected: input.slack.oauthConnected,
					tokenStored: token.stored,
					tokenConfigured: token.configured,
					teamName: input.slack.teamName,
					oauthReady: input.slack.oauthReady,
				},
				gmail: null,
			});
			continue;
		}

		if (item.id === "gmail") {
			const mailbox = input.gmailMailbox || "the store inbox";
			cards.push({
				id: item.id,
				title,
				subtitle: current.configured ? mailbox : item.description,
				searchText: [
					title,
					item.name,
					item.description,
					mailbox,
				]
					.join(" ")
					.toLowerCase(),
				iconUrl: null,
				markId: "google",
				connected: current.configured,
				credentialStored: current.stored,
				remainsConnected: current.fromEnv,
				credential: credentialOf(field),
				statusNote: current.stored
					? "A refresh token is saved in the app."
					: current.fromEnv
						? "A refresh token is set on the server."
						: null,
				slack: null,
				gmail: {
					connected: current.configured,
					stored: current.stored,
					mailbox,
					canReconnect: input.gmailCanReconnect,
				},
			});
			continue;
		}

		if (item.id === "recharge") {
			const token = presenceOf(input.presence, "RECHARGE_API_TOKEN");
			const connected = current.configured || token.configured;
			const aliasOnly = !current.configured && token.configured;
			cards.push({
				id: item.id,
				title,
				subtitle,
				searchText: [title, item.name, item.description]
					.join(" ")
					.toLowerCase(),
				iconUrl: null,
				markId: item.id,
				connected,
				credentialStored: current.stored,
				remainsConnected: current.fromEnv || token.configured,
				credential: credentialOf(field),
				statusNote: noteFor(
					connected,
					current.stored,
					aliasOnly ? "Connected with the API token saved in Settings." : null,
				),
				slack: null,
				gmail: null,
			});
			continue;
		}

		cards.push({
			id: item.id,
			title,
			subtitle,
			searchText: [title, item.name, item.description].join(" ").toLowerCase(),
			iconUrl: null,
			markId: item.id,
			connected: current.configured,
			credentialStored: current.stored,
			remainsConnected: current.fromEnv,
			credential: credentialOf(field),
			statusNote: noteFor(current.configured, current.stored, null),
			slack: null,
			gmail: null,
		});
	}

	return cards.sort((a, b) => a.title.localeCompare(b.title));
}
