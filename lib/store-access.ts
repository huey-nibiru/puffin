import { unscopedQuery } from "@/db";
import { ensureTestShopConnection } from "@/lib/shopify/test-store";
import { createTtlCache } from "@/lib/ttl-cache";

const shopConnectionCache = createTtlCache<boolean>(5 * 60_000, 50);

/** A workspace can answer customers only after Shopify has issued a usable token. */
export async function shopConnectionForWorkspace(
	workspaceId: string | null | undefined,
): Promise<boolean> {
	if (!workspaceId) return false;
	return shopConnectionCache.get(workspaceId, async () => {
		try {
			await ensureTestShopConnection();
		} catch (error) {
			console.error("[shopify] test store connection failed", error);
		}
		const [row] = await unscopedQuery<{
			domain: string | null;
			hasToken: boolean;
			hasRefresh: boolean;
		}>(
			`SELECT shopify_shop_domain AS domain,
			        (shopify_access_token IS NOT NULL) AS "hasToken",
			        (shopify_refresh_token IS NOT NULL) AS "hasRefresh"
			 FROM workspaces WHERE id = $1 LIMIT 1`,
			[workspaceId],
		);
		if (!row?.domain) return false;
		return row.hasToken || row.hasRefresh;
	});
}

export function forgetShopConnection(workspaceId?: string) {
	if (workspaceId) shopConnectionCache.drop(workspaceId);
	else shopConnectionCache.clear();
}
