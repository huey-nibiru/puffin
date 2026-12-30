import { createHmac, timingSafeEqual } from "node:crypto";
import { unscopedQuery } from "@/db";
import { auth, forgetMemberships } from "@/lib/auth";
import { forgetShopConnection } from "@/lib/store-access";
import {
	clearSignedOut,
	forgetWorkspaceBrand,
	genericPlaybook,
	issueWorkspaceCookie,
} from "@/lib/workspace";
import { tokenRequest } from "./client";
import { isShopDomain } from "./frame";

export { isShopDomain };

export const SHOPIFY_SCOPES = [
	"read_orders",
	"write_orders",
	"read_products",
	"read_customers",
	"read_draft_orders",
	"write_draft_orders",
	"read_fulfillments",
].join(",");

const SHOPIFY_API_VERSION = "2026-07";

type IdTokenPayload = {
	iss: string;
	dest: string;
	aud: string;
	sub: string;
	exp: number;
	nbf: number;
};

type AssociatedUser = {
	email?: string;
	first_name?: string;
	last_name?: string;
	account_owner?: boolean;
	email_verified?: boolean;
};

export function shopifyClientId(): string {
	const value = process.env.SHOPIFY_CLIENT_ID?.trim();
	if (!value) throw new Error("missing_config");
	return value;
}

function shopifyClientSecret(): string {
	const value = process.env.SHOPIFY_CLIENT_SECRET?.trim();
	if (!value) throw new Error("missing_config");
	return value;
}

export function verifyShopifyIdToken(token: string | null | undefined): IdTokenPayload {
	if (!token) throw new Error("invalid_id_token");
	const [header, payload, signature] = token.split(".");
	if (!header || !payload || !signature) throw new Error("invalid_id_token");
	const expected = createHmac("sha256", shopifyClientSecret())
		.update(`${header}.${payload}`)
		.digest();
	const actual = Buffer.from(signature, "base64url");
	if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
		throw new Error("invalid_id_token");
	}
	const claims = JSON.parse(
		Buffer.from(payload, "base64url").toString("utf8"),
	) as IdTokenPayload;
	const now = Math.floor(Date.now() / 1000);
	if (claims.exp <= now - 5 || claims.nbf > now + 5) throw new Error("invalid_id_token");
	if (claims.aud !== shopifyClientId()) throw new Error("invalid_id_token");
	const issuerHost = new URL(claims.iss).hostname;
	const destHost = new URL(claims.dest).hostname;
	if (issuerHost !== destHost || !isShopDomain(destHost)) {
		throw new Error("invalid_id_token");
	}
	return claims;
}

export function verifyShopifyHmac(searchParams: URLSearchParams): boolean {
	const hmac = searchParams.get("hmac");
	if (!hmac) return false;
	const message = [...searchParams.entries()]
		.filter(([key]) => key !== "hmac" && key !== "signature")
		.sort(([left], [right]) => left.localeCompare(right))
		.map(([key, value]) => `${key}=${value}`)
		.join("&");
	const expected = createHmac("sha256", shopifyClientSecret())
		.update(message)
		.digest("hex");
	const actual = Buffer.from(hmac);
	const wanted = Buffer.from(expected);
	return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

export function verifyWebhookHmac(rawBody: string, header: string | null): boolean {
	if (!header) return false;
	const expected = createHmac("sha256", shopifyClientSecret())
		.update(rawBody, "utf8")
		.digest("base64");
	const actual = Buffer.from(header);
	const wanted = Buffer.from(expected);
	return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

function authorizeQuery(options: { redirectUri: string; state: string }): string {
	return new URLSearchParams({
		client_id: shopifyClientId(),
		scope: SHOPIFY_SCOPES,
		redirect_uri: options.redirectUri,
		state: options.state,
	}).toString();
}

/** Grant path on admin.shopify.com. The myshopify `/admin/oauth/authorize` path 404s there. */
function authorizePath(options: { redirectUri: string; state: string }): string {
	return `/oauth/authorize?${authorizeQuery(options)}`;
}

/**
 * Open the store grant screen. Account login already ran, and the store
 * login path 404s once that store session is signed in.
 */
export function installUrl(
	shop: string,
	options: { redirectUri: string; state: string },
): string {
	const authorize = new URL(`https://${shop}/admin/oauth/authorize`);
	authorize.searchParams.set("client_id", shopifyClientId());
	authorize.searchParams.set("scope", SHOPIFY_SCOPES);
	authorize.searchParams.set("redirect_uri", options.redirectUri);
	authorize.searchParams.set("state", options.state);
	return authorize.toString();
}

/** Shopify opens a standalone app on its own origin with shop and hmac. */
export function shopifyLaunchShop(searchParams: URLSearchParams): string | null {
	const shop = searchParams.get("shop")?.trim().toLowerCase() ?? "";
	if (!isShopDomain(shop) || !searchParams.get("hmac")) return null;
	if (!verifyShopifyHmac(searchParams)) return null;
	return shop;
}

/**
 * Shopify login, then the stores on that account. Picking a store opens that
 * store's grant screen, which returns to this app's callback with the code.
 */
export function installUrlForChosenStore(options: {
	redirectUri: string;
	state: string;
}): string {
	const picker = new URL("https://admin.shopify.com/");
	picker.searchParams.set("no_redirect", "true");
	picker.searchParams.set("redirect", authorizePath(options));
	const login = new URL("https://admin.shopify.com/login");
	login.searchParams.set("redirect", `${picker.pathname}${picker.search}`);
	return login.toString();
}

export function installStateCookie(shop: string | null, state: string): string {
	return shop ? `${shop}.${state}` : `*.${state}`;
}

export function installStateMatches(cookieValue: string, shop: string, state: string): boolean {
	if (!state) return false;
	let value = cookieValue;
	try {
		value = decodeURIComponent(cookieValue);
	} catch {
		return false;
	}
	return value === `*.${state}` || value === `${shop}.${state}`;
}

export const SHOPIFY_NEXT_COOKIE = "puffin_shopify_next";

/** Relative path to open after Shopify OAuth. Defaults to store settings. */
export function safeShopifyNextPath(value: string | null | undefined): string {
	if (
		!value ||
		!value.startsWith("/") ||
		value.startsWith("//") ||
		value.includes("\\") ||
		value.includes("://")
	) {
		return "/settings/store";
	}
	return value;
}

export function shopifyNextFromCookie(cookieHeader: string | null): string {
	const raw =
		(cookieHeader ?? "")
			.split(";")
			.map((part) => part.trim())
			.find((part) => part.startsWith(`${SHOPIFY_NEXT_COOKIE}=`))
			?.slice(SHOPIFY_NEXT_COOKIE.length + 1) ?? "";
	if (!raw) return "/settings/store";
	try {
		return safeShopifyNextPath(decodeURIComponent(raw));
	} catch {
		return "/settings/store";
	}
}

async function requestOperationsCatalog(workspaceId: string): Promise<void> {
	try {
		await unscopedQuery(
			`UPDATE ops_sync_state
			 SET last_imported_at = NULL, updated_at = now()
			 WHERE workspace_id = $1`,
			[workspaceId],
		);
	} catch {
		// Operations tables are created the first time the planner loads.
	}
}

/**
 * Validates the merchant session, stores an offline token on the shop's
 * workspace, and signs the browser into that workspace.
 */
export async function connectShopFromIdToken(idToken: string): Promise<{
	slug: string;
	shop: string;
	sessionToken: string;
}> {
	const claims = verifyShopifyIdToken(idToken);
	const shop = new URL(claims.dest).hostname;
	const offline = await tokenRequest(shop, {
		client_id: shopifyClientId(),
		client_secret: shopifyClientSecret(),
		grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
		subject_token: idToken,
		subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
		requested_token_type: "urn:shopify:params:oauth:token-type:offline-access-token",
		expiring: "1",
	});
	const staff = await staffFromOnlineToken(shop, idToken);
	const profile = await shopProfile(shop, offline.access_token);
	const workspace = await upsertShopWorkspace({
		shop,
		name: profile.name,
		email: staff?.email || profile.email,
		accessToken: offline.access_token,
		refreshToken: offline.refresh_token ?? null,
		scope: offline.scope ?? SHOPIFY_SCOPES,
		expiresIn: offline.expires_in,
		attachWorkspaceId: await shopLessWorkspaceId(),
	});
	await requestOperationsCatalog(workspace.id);
	const person = await ensureMember({
		workspaceId: workspace.id,
		email: staff?.email || profile.email,
		name: staff?.name || profile.name,
		role: staff?.accountOwner === false ? "agent" : "admin",
	});
	await ensureSignedInAdmin(workspace.id);
	const sessionToken = await issueWorkspaceCookie({
		workspaceId: workspace.id,
		userId: person.id,
		email: person.email,
		name: person.name,
		role: person.role,
		shop,
	});
	await clearSignedOut();
	return { slug: workspace.slug, shop, sessionToken };
}

export async function connectShopFromCode(options: {
	shop: string;
	code: string;
}): Promise<{ slug: string }> {
	const token = await tokenRequest(options.shop, {
		client_id: shopifyClientId(),
		client_secret: shopifyClientSecret(),
		code: options.code,
		expiring: "1",
	});
	return connectShopWithToken(options.shop, token);
}

/**
 * After Shopify managed install, mint a token for a store that already approved
 * the app. This avoids a second merchant confirmation.
 */
export async function connectInstalledShop(shop: string): Promise<{ slug: string }> {
	const token = await tokenRequest(shop, {
		grant_type: "client_credentials",
		client_id: shopifyClientId(),
		client_secret: shopifyClientSecret(),
	});
	return connectShopWithToken(shop, token);
}

async function connectShopWithToken(
	shop: string,
	token: {
		access_token: string;
		refresh_token?: string;
		expires_in: number;
		scope?: string;
	},
): Promise<{ slug: string }> {
	const profile = await shopProfile(shop, token.access_token);
	const workspace = await upsertShopWorkspace({
		shop,
		name: profile.name,
		email: profile.email,
		accessToken: token.access_token,
		refreshToken: token.refresh_token ?? null,
		scope: token.scope ?? SHOPIFY_SCOPES,
		expiresIn: token.expires_in,
		attachWorkspaceId: await shopLessWorkspaceId(),
	});
	await requestOperationsCatalog(workspace.id);
	await clearSignedOut();
	const signedIn = await ensureSignedInAdmin(workspace.id);
	const person = signedIn
		? signedIn
		: profile.email
			? await ensureMember({
					workspaceId: workspace.id,
					email: profile.email,
					name: profile.name,
					role: "admin",
				})
			: null;
	if (person) {
		await issueWorkspaceCookie({
			workspaceId: workspace.id,
			userId: person.id,
			email: person.email,
			name: person.name,
			role: person.role,
			shop,
		});
	}
	return { slug: workspace.slug };
}

export async function disconnectShop(shop: string): Promise<void> {
	await unscopedQuery(
		`UPDATE workspaces
		 SET shopify_access_token = NULL,
		     shopify_refresh_token = NULL,
		     shopify_token_expires_at = NULL,
		     updated_at = now()
		 WHERE shopify_shop_domain = $1`,
		[shop],
	);
	forgetWorkspaceBrand();
	forgetShopConnection();
}

async function staffFromOnlineToken(
	shop: string,
	idToken: string,
): Promise<{ email: string; name: string | null; accountOwner: boolean } | null> {
	try {
		const token = await tokenRequest(shop, {
			client_id: shopifyClientId(),
			client_secret: shopifyClientSecret(),
			grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
			subject_token: idToken,
			subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
			requested_token_type: "urn:shopify:params:oauth:token-type:online-access-token",
		});
		const user = (token as { associated_user?: AssociatedUser }).associated_user;
		const email = user?.email?.trim().toLowerCase();
		if (!email) return null;
		const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ") || null;
		return { email, name, accountOwner: user?.account_owner !== false };
	} catch (error) {
		console.error("[shopify] online token exchange failed", error);
		return null;
	}
}

async function shopProfile(
	shop: string,
	accessToken: string,
): Promise<{ name: string; email: string | null }> {
	const res = await fetch(
		`https://${shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-Shopify-Access-Token": accessToken,
			},
			body: JSON.stringify({
				query: "query ShopProfile { shop { name email contactEmail } }",
			}),
		},
	);
	if (!res.ok) return { name: shop.replace(".myshopify.com", ""), email: null };
	const json = (await res.json()) as {
		data?: { shop?: { name?: string; email?: string; contactEmail?: string } };
	};
	const name = json.data?.shop?.name?.trim() || shop.replace(".myshopify.com", "");
	const email =
		json.data?.shop?.email?.trim().toLowerCase() ||
		json.data?.shop?.contactEmail?.trim().toLowerCase() ||
		null;
	return { name, email };
}

/** The signed-in desk, when it does not already belong to a shop. */
async function shopLessWorkspaceId(): Promise<string | null> {
	const session = await auth();
	if (!session?.hasAccess || !session.activeWorkspaceId || !session.user?.id) {
		return null;
	}
	const rows = await unscopedQuery<{ id: string }>(
		`SELECT w.id
		 FROM workspaces w
		 INNER JOIN memberships m ON m.workspace_id = w.id
		 WHERE w.id = $1
		   AND m.user_id = $2
		   AND m.status = 'active'
		   AND w.shopify_shop_domain IS NULL
		 LIMIT 1`,
		[session.activeWorkspaceId, session.user.id],
	);
	return rows[0]?.id ?? null;
}

async function upsertShopWorkspace(input: {
	shop: string;
	name: string;
	email: string | null;
	accessToken: string;
	refreshToken: string | null;
	scope: string;
	expiresIn: number;
	attachWorkspaceId?: string | null;
}): Promise<{ id: string; slug: string }> {
	const existing = await unscopedQuery<{ id: string; slug: string }>(
		`SELECT id, slug FROM workspaces WHERE shopify_shop_domain = $1 LIMIT 1`,
		[input.shop],
	);
	const expiresAt = new Date(Date.now() + input.expiresIn * 1000).toISOString();
	if (existing[0]) {
		await unscopedQuery(
			`UPDATE workspaces
			 SET name = $2,
			     shopify_access_token = $3,
			     shopify_refresh_token = $4,
			     shopify_scope = $5,
			     shopify_token_expires_at = $6,
			     updated_at = now()
			 WHERE id = $1`,
			[
				existing[0].id,
				input.name,
				input.accessToken,
				input.refreshToken,
				input.scope,
				expiresAt,
			],
		);
		forgetWorkspaceBrand(existing[0].id);
		forgetShopConnection(existing[0].id);
		return existing[0];
	}
	if (input.attachWorkspaceId) {
		const attached = await unscopedQuery<{ id: string; slug: string }>(
			`UPDATE workspaces
			 SET shopify_shop_domain = $2,
			     shopify_access_token = $3,
			     shopify_refresh_token = $4,
			     shopify_scope = $5,
			     shopify_token_expires_at = $6,
			     updated_at = now()
			 WHERE id = $1 AND shopify_shop_domain IS NULL
			 RETURNING id, slug`,
			[
				input.attachWorkspaceId,
				input.shop,
				input.accessToken,
				input.refreshToken,
				input.scope,
				expiresAt,
			],
		);
		if (attached[0]) {
			forgetWorkspaceBrand(attached[0].id);
			forgetShopConnection(attached[0].id);
			return attached[0];
		}
	}
	const slug = await uniqueSlug(input.shop.replace(/\.myshopify\.com$/i, ""));
	const fromEmail = input.email || `support@${slug}.example`;
	const rows = await unscopedQuery<{ id: string; slug: string }>(
		`INSERT INTO workspaces (
			slug, name, support_from_name, support_from_email, ticket_prefix, signature, playbook,
			shopify_shop_domain, shopify_access_token, shopify_refresh_token, shopify_scope, shopify_token_expires_at
		) VALUES (
			$1, $2, $2, $3, $1, $4, $5, $6, $7, $8, $9, $10
		) RETURNING id, slug`,
		[
			slug,
			input.name,
			fromEmail,
			input.name,
			genericPlaybook(input.name, input.name),
			input.shop,
			input.accessToken,
			input.refreshToken,
			input.scope,
			expiresAt,
		],
	);
	const created = rows[0];
	if (!created) throw new Error("Could not create the workspace");
	forgetWorkspaceBrand();
	forgetShopConnection();
	return created;
}

async function uniqueSlug(raw: string): Promise<string> {
	const base = raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "store";
	const taken = await unscopedQuery<{ slug: string }>(
		`SELECT slug FROM workspaces WHERE slug = $1 OR slug LIKE $2`,
		[base, `${base}-%`],
	);
	const slugs = new Set(taken.map((row) => row.slug));
	if (!slugs.has(base)) return base;
	for (let n = 2; n < 100; n++) {
		const next = `${base}-${n}`;
		if (!slugs.has(next)) return next;
	}
	return `${base}-${Date.now().toString(36)}`;
}

/** The person who connected the shop is an admin of that desk, even with no store yet. */
async function ensureSignedInAdmin(workspaceId: string): Promise<{
	id: string;
	email: string;
	name: string | null;
	role: "admin" | "agent";
} | null> {
	const session = await auth();
	const email = session?.user?.email?.trim().toLowerCase();
	if (!email) return null;
	forgetMemberships(email);
	return ensureMember({
		workspaceId,
		email,
		name: session?.user?.name ?? null,
		role: "admin",
	});
}

async function ensureMember(input: {
	workspaceId: string;
	email: string | null;
	name: string | null;
	role: "admin" | "agent";
}): Promise<{ id: string; email: string; name: string | null; role: "admin" | "agent" }> {
	if (!input.email) throw new Error("Shopify did not return an email for this store");
	const users = await unscopedQuery<{ id: string; name: string | null }>(
		`SELECT id, name FROM users WHERE email = $1 LIMIT 1`,
		[input.email],
	);
	let userId = users[0]?.id;
	if (!userId) {
		const created = await unscopedQuery<{ id: string }>(
			`INSERT INTO users (email, name, status, approved_at)
			 VALUES ($1, $2, 'active', now())
			 RETURNING id`,
			[input.email, input.name],
		);
		userId = created[0]?.id;
	}
	if (!userId) throw new Error("Could not save the store member");
	await unscopedQuery(
		`INSERT INTO memberships (workspace_id, user_id, role, status, approved_at)
		 VALUES ($1, $2, $3, 'active', now())
		 ON CONFLICT (workspace_id, user_id)
		 DO UPDATE SET status = 'active', role = EXCLUDED.role, updated_at = now()`,
		[input.workspaceId, userId, input.role],
	);
	return { id: userId, email: input.email, name: input.name, role: input.role };
}
