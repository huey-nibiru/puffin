const SHOPIFY_API_VERSION = "2026-07";

const shopDomain = process.env.SHOPIFY_SHOP_DOMAIN; // e.g. "drinknooly.myshopify.com"
const clientId = process.env.SHOPIFY_CLIENT_ID;
const clientSecret = process.env.SHOPIFY_CLIENT_SECRET;

if (!shopDomain || !clientId || !clientSecret) {
	throw new Error(
		"SHOPIFY_SHOP_DOMAIN, SHOPIFY_CLIENT_ID, and SHOPIFY_CLIENT_SECRET must all be set to use the Shopify client",
	);
}

export function getShopifyShopDomain(): string {
	return shopDomain!;
}

const tokenEndpoint = `https://${shopDomain}/admin/oauth/access_token`;
const graphqlEndpoint = `https://${shopDomain}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;

interface CachedToken {
	accessToken: string;
	expiresAt: number; // epoch ms
}

// Module-level cache. Persists across warm invocations on Vercel Fluid
// compute within the same process, so most requests skip the token fetch
// entirely. On a cold start this is just null and gets refetched once —
// no external store needed for a single-process cron job like this.
let cachedToken: CachedToken | null = null;

// Dev Dashboard apps (anything created after Jan 1, 2026) use the OAuth
// client credentials grant instead of a static shpat_ token. Tokens expire
// after 24h (86399s) — this fetches a fresh one and refreshes automatically
// a minute before expiry, rather than requiring a human to paste a new
// token into .env periodically.
async function getAccessToken(forceRefresh = false): Promise<string> {
	const now = Date.now();

	if (!forceRefresh && cachedToken && cachedToken.expiresAt - now > 60_000) {
		return cachedToken.accessToken;
	}

	const res = await fetch(tokenEndpoint, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "client_credentials",
			client_id: clientId!,
			client_secret: clientSecret!,
		}),
	});

	if (!res.ok) {
		const body = await res.text();
		throw new Error(
			`Failed to obtain Shopify access token (${res.status}): ${body}`,
		);
	}

	const json = (await res.json()) as {
		access_token: string;
		scope: string;
		expires_in: number;
	};

	cachedToken = {
		accessToken: json.access_token,
		expiresAt: now + json.expires_in * 1000,
	};

	return cachedToken.accessToken;
}

interface GraphQLResponse<T> {
	data?: T;
	errors?: Array<{ message: string }>;
	extensions?: {
		cost?: {
			requestedQueryCost: number;
			actualQueryCost: number;
			throttleStatus: {
				maximumAvailable: number;
				currentlyAvailable: number;
				restoreRate: number;
			};
		};
	};
}

/**
 * Executes a GraphQL Admin API request, retrying on throttling and on an
 * expired/rejected token (a 401 forces one token refresh + retry, in case
 * the cached token was revoked or clock drift put us past its actual
 * expiry despite the 60s buffer).
 */
export async function shopifyGraphQL<T = any>(
	query: string,
	variables?: Record<string, unknown>,
	retriesLeft = 5,
): Promise<T> {
	const accessToken = await getAccessToken();

	const res = await fetch(graphqlEndpoint, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"X-Shopify-Access-Token": accessToken,
		},
		body: JSON.stringify({ query, variables }),
		signal: AbortSignal.timeout(12_000),
	});

	if (res.status === 401 && retriesLeft > 0) {
		await getAccessToken(true); // force a fresh token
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
		const throttled = json.errors.some((e) =>
			e.message.toLowerCase().includes("throttled"),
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
			`Shopify GraphQL errors: ${json.errors.map((e) => e.message).join("; ")}`,
		);
	}

	if (!json.data) {
		throw new Error("Shopify GraphQL response had no data and no errors");
	}

	return json.data;
}

function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
