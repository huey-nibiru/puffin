import { unscopedQuery } from "@/db";
import {
	bindRequestWorkspace,
	currentWorkspaceId,
	workspaceIdForQuery,
} from "@/lib/workspace";

const SHOPIFY_API_VERSION = "2026-07";

type TokenRow = {
	id: string;
	shopify_shop_domain: string | null;
	shopify_access_token: string | null;
	shopify_refresh_token: string | null;
	shopify_token_expires_at: Date | string | null;
};

type CachedToken = {
	accessToken: string;
	expiresAt: number;
};

const tokenCache = new Map<string, CachedToken>();

export async function getShopifyShopDomain(): Promise<string> {
	const row = await tokenRow();
	if (!row.shopify_shop_domain) {
		throw new Error("This workspace has no Shopify store connected");
	}
	return row.shopify_shop_domain;
}

/** False when this workspace has no shop. Reads can skip Shopify instead of failing. */
export async function isShopifyConnected(): Promise<boolean> {
	const row = await tokenRow();
	return Boolean(row.shopify_shop_domain?.trim());
}

interface GraphQLResponse<T> {
	data?: T;
	errors?: Array<{ message: string }>;
	extensions?: {
		cost?: {
			throttleStatus: {
				currentlyAvailable: number;
				restoreRate: number;
			};
		};
	};
}

/**
 * Admin GraphQL for the active workspace. The shop and token come from that
 * workspace, not from process env.
 */
export async function shopifyGraphQL<T = unknown>(
	query: string,
	variables?: Record<string, unknown>,
	retriesLeft = 5,
): Promise<T> {
	const row = await tokenRow();
	const domain = row.shopify_shop_domain;
	if (!domain) throw new Error("This workspace has no Shopify store connected");
	const accessToken = await accessTokenFor(row);

	const res = await fetch(
		`https://${domain}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-Shopify-Access-Token": accessToken,
			},
			body: JSON.stringify({ query, variables }),
			signal: AbortSignal.timeout(12_000),
		},
	);

	if (res.status === 401 && retriesLeft > 0) {
		tokenCache.delete(row.id);
		await accessTokenFor(row, true);
		return shopifyGraphQL<T>(query, variables, retriesLeft - 1);
	}

	if (res.status === 429 && retriesLeft > 0) {
		await sleep(1000);
		return shopifyGraphQL<T>(query, variables, retriesLeft - 1);
	}

	if (!res.ok) {
		const body = await res.text();
		throw new Error(`Shopify GraphQL request failed (${res.status}): ${body}`);
	}

	const json = (await res.json()) as GraphQLResponse<T>;

	if (json.errors?.length) {
		const throttled = json.errors.some((error) =>
			error.message.toLowerCase().includes("throttled"),
		);
		if (throttled && retriesLeft > 0) {
			const throttle = json.extensions?.cost?.throttleStatus;
			const deficit = throttle
				? Math.max(0, 50 - throttle.currentlyAvailable)
				: 50;
			const waitMs = throttle ? (deficit / throttle.restoreRate) * 1000 : 1000;
			await sleep(Math.min(waitMs, 5000));
			return shopifyGraphQL<T>(query, variables, retriesLeft - 1);
		}
		throw new Error(
			`Shopify GraphQL errors: ${json.errors.map((error) => error.message).join("; ")}`,
		);
	}

	if (!json.data) {
		throw new Error("Shopify GraphQL response had no data and no errors");
	}

	return json.data;
}

async function tokenRow(): Promise<TokenRow> {
	let workspaceId = currentWorkspaceId();
	if (!workspaceId) {
		workspaceId = await workspaceIdForQuery();
		if (workspaceId) await bindRequestWorkspace(workspaceId);
	}
	if (!workspaceId) throw new Error("No workspace is active for Shopify");
	const rows = await unscopedQuery<TokenRow>(
		`SELECT id, shopify_shop_domain, shopify_access_token, shopify_refresh_token, shopify_token_expires_at
		 FROM workspaces WHERE id = $1 LIMIT 1`,
		[workspaceId],
	);
	const row = rows[0];
	if (!row) throw new Error("Workspace not found");
	return row;
}

async function accessTokenFor(row: TokenRow, force = false): Promise<string> {
	const cached = tokenCache.get(row.id);
	const now = Date.now();
	if (!force && cached && cached.expiresAt - now > 60_000)
		return cached.accessToken;

	const expiresAt = row.shopify_token_expires_at
		? new Date(row.shopify_token_expires_at).getTime()
		: null;
	if (
		!force &&
		row.shopify_access_token &&
		(expiresAt == null || expiresAt - now > 60_000)
	) {
		tokenCache.set(row.id, {
			accessToken: row.shopify_access_token,
			expiresAt: expiresAt ?? now + 60 * 60 * 1000,
		});
		return row.shopify_access_token;
	}

	if (row.shopify_refresh_token && row.shopify_shop_domain) {
		const refreshed = await refreshOfflineToken(
			row.shopify_shop_domain,
			row.shopify_refresh_token,
		);
		await storeToken(row.id, refreshed);
		tokenCache.set(row.id, refreshed);
		return refreshed.accessToken;
	}

	if (row.shopify_shop_domain) {
		const minted = await clientCredentialsToken(row.shopify_shop_domain);
		tokenCache.set(row.id, minted);
		return minted.accessToken;
	}

	throw new Error("This workspace has no Shopify credentials");
}

async function refreshOfflineToken(
	shop: string,
	refreshToken: string,
): Promise<CachedToken & { refreshToken: string }> {
	const body = await tokenRequest(shop, {
		client_id: requiredEnv("SHOPIFY_CLIENT_ID"),
		client_secret: requiredEnv("SHOPIFY_CLIENT_SECRET"),
		grant_type: "refresh_token",
		refresh_token: refreshToken,
	});
	return {
		accessToken: body.access_token,
		refreshToken: body.refresh_token ?? refreshToken,
		expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
	};
}

/** Dev Dashboard client-credentials grant for a store that installed this app. */
async function clientCredentialsToken(shop: string): Promise<CachedToken> {
	const body = await tokenRequest(shop, {
		grant_type: "client_credentials",
		client_id: requiredEnv("SHOPIFY_CLIENT_ID"),
		client_secret: requiredEnv("SHOPIFY_CLIENT_SECRET"),
	});
	return {
		accessToken: body.access_token,
		expiresAt: Date.now() + body.expires_in * 1000,
	};
}

async function storeToken(
	workspaceId: string,
	token: CachedToken & { refreshToken?: string },
): Promise<void> {
	await unscopedQuery(
		`UPDATE workspaces
		 SET shopify_access_token = $2,
		     shopify_refresh_token = COALESCE($3, shopify_refresh_token),
		     shopify_token_expires_at = $4,
		     updated_at = now()
		 WHERE id = $1`,
		[
			workspaceId,
			token.accessToken,
			token.refreshToken ?? null,
			new Date(token.expiresAt).toISOString(),
		],
	);
}

type TokenResponse = {
	access_token: string;
	refresh_token?: string;
	expires_in: number;
	scope?: string;
};

export async function tokenRequest(
	shop: string,
	params: Record<string, string>,
): Promise<TokenResponse> {
	const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams(params),
	});
	if (!res.ok) {
		const body = await res.text();
		throw new Error(`Shopify token request failed (${res.status}): ${body}`);
	}
	return (await res.json()) as TokenResponse;
}

function requiredEnv(name: string): string {
	const value = process.env[name]?.trim();
	if (!value) throw new Error(`${name} is not set`);
	return value;
}

function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
