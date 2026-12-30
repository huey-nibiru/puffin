import { unscopedQuery } from "@/db";
import { shopifyTestStoreDomain } from "./test-store-env";
import { tokenRequest } from "./token-request";

export { shopifyTestStoreDomain };

type TestWorkspaceRow = {
	id: string;
	slug: string;
	shopify_shop_domain: string | null;
	shopify_access_token: string | null;
	shopify_scope: string | null;
	shopify_token_expires_at: Date | string | null;
};

const connecting = new Map<string, Promise<void>>();
const TEST_SHOP_TTL_MS = 5 * 60_000;
let ensuredShop = "";
let ensuredAt = 0;
let writes = 0;

/** Increments when test-mode shop wiring changes a workspace row. */
export function testShopConnectionWrites(): number {
	return writes;
}

export async function ensureTestShopConnection(): Promise<void> {
	const shop = shopifyTestStoreDomain();
	if (!shop) return;
	if (ensuredShop === shop && Date.now() - ensuredAt < TEST_SHOP_TTL_MS) {
		return;
	}
	const pending = connecting.get(shop);
	if (pending) {
		await pending;
		return;
	}
	const work = ensureTestWorkspace(shop)
		.then(() => {
			ensuredShop = shop;
			ensuredAt = Date.now();
		})
		.finally(() => {
			connecting.delete(shop);
		});
	connecting.set(shop, work);
	await work;
}

async function ensureTestWorkspace(shop: string): Promise<void> {
	const slug = shop.replace(/\.myshopify\.com$/i, "");
	let workspace = await findWorkspace(
		`SELECT id, slug, shopify_shop_domain, shopify_access_token, shopify_scope, shopify_token_expires_at
		 FROM workspaces WHERE slug = $1 LIMIT 1`,
		[slug],
	);
	if (!workspace) {
		workspace = await createTestWorkspace(slug, shop);
	}

	await unscopedQuery(
		`UPDATE workspaces
		 SET shopify_shop_domain = NULL,
		     shopify_access_token = NULL,
		     shopify_refresh_token = NULL,
		     shopify_scope = NULL,
		     shopify_token_expires_at = NULL,
		     updated_at = now()
		 WHERE shopify_shop_domain = $1 AND id <> $2`,
		[shop, workspace.id],
	);
	writes += 1;

	if (workspace.shopify_shop_domain !== shop || !tokenStillValid(workspace)) {
		const token = await mintTestToken(shop);
		const profile = await shopProfile(shop, token.accessToken);
		await unscopedQuery(
			`UPDATE workspaces
			 SET name = $2,
			     shopify_shop_domain = $3,
			     shopify_access_token = $4,
			     shopify_refresh_token = NULL,
			     shopify_scope = $5,
			     shopify_token_expires_at = $6,
			     updated_at = now()
			 WHERE id = $1`,
			[
				workspace.id,
				profile.name,
				shop,
				token.accessToken,
				token.scope,
				new Date(token.expiresAt).toISOString(),
			],
		);
		await unscopedQuery(
			`INSERT INTO stores (account_id, name, domain)
			 VALUES ($1, $2, $3)
			 ON CONFLICT (account_id, domain) DO NOTHING`,
			[workspace.id, profile.name, shop],
		);
		writes += 1;
	}

	await grantExistingMembers(workspace.id);
}

async function createTestWorkspace(
	slug: string,
	shop: string,
): Promise<TestWorkspaceRow> {
	const name = slug;
	const playbook = `Write like a person at ${name}, not a help desk.

Two or three short paragraphs: acknowledge the issue, say what is happening, then what happens next.
Sign with the workspace signature. Do not invent tracking numbers, refunds, or order details.

Signature: ${name}
`;
	const [created] = await unscopedQuery<TestWorkspaceRow>(
		`INSERT INTO workspaces (
			slug, name, support_from_name, support_from_email, ticket_prefix, signature, playbook
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7
		)
		RETURNING id, slug, shopify_shop_domain, shopify_access_token, shopify_scope, shopify_token_expires_at`,
		[slug, name, name, `support@${slug}.example`, slug, name, playbook],
	);
	if (!created) throw new Error(`Could not create the ${shop} workspace`);
	return created;
}

async function grantExistingMembers(workspaceId: string): Promise<void> {
	await unscopedQuery(
		`INSERT INTO memberships (workspace_id, user_id, role, status, approved_at)
		 SELECT DISTINCT $1::uuid, m.user_id, 'admin'::user_role, 'active'::user_status, now()
		 FROM memberships m
		 WHERE m.status = 'active'
		   AND m.workspace_id <> $1
		 ON CONFLICT (workspace_id, user_id)
		 DO UPDATE SET status = 'active', role = 'admin', updated_at = now()`,
		[workspaceId],
	);
}

async function mintTestToken(shop: string): Promise<{
	accessToken: string;
	scope: string | null;
	expiresAt: number;
}> {
	const body = await tokenRequest(shop, {
		grant_type: "client_credentials",
		client_id: process.env.SHOPIFY_CLIENT_ID!.trim(),
		client_secret: process.env.SHOPIFY_CLIENT_SECRET!.trim(),
	});
	return {
		accessToken: body.access_token,
		scope: body.scope ?? null,
		expiresAt: Date.now() + body.expires_in * 1000,
	};
}

async function shopProfile(
	shop: string,
	accessToken: string,
): Promise<{ name: string; email: string | null }> {
	const res = await fetch(`https://${shop}/admin/api/2026-07/graphql.json`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"X-Shopify-Access-Token": accessToken,
		},
		body: JSON.stringify({
			query:
				"query ShopProfile { shop { name email contactEmail myshopifyDomain } }",
		}),
	});
	if (!res.ok) {
		return { name: shop.replace(/\.myshopify\.com$/i, ""), email: null };
	}
	const json = (await res.json()) as {
		data?: {
			shop?: {
				name?: string;
				email?: string;
				contactEmail?: string;
			};
		};
	};
	const name =
		json.data?.shop?.name?.trim() || shop.replace(/\.myshopify\.com$/i, "");
	const email =
		json.data?.shop?.email?.trim().toLowerCase() ||
		json.data?.shop?.contactEmail?.trim().toLowerCase() ||
		null;
	return { name, email };
}

async function findWorkspace(
	sql: string,
	params: unknown[],
): Promise<TestWorkspaceRow | null> {
	const [row] = await unscopedQuery<TestWorkspaceRow>(sql, params);
	return row ?? null;
}

function tokenStillValid(row: TestWorkspaceRow): boolean {
	if (!row.shopify_access_token?.trim()) return false;
	if (!row.shopify_token_expires_at) return true;
	return new Date(row.shopify_token_expires_at).getTime() - Date.now() > 60_000;
}
