import { unscopedQuery } from "@/db";

/** A workspace can answer customers only after Shopify has issued a usable token. */
export async function shopConnectionForWorkspace(
	workspaceId: string | null | undefined,
): Promise<boolean> {
	if (!workspaceId) return false;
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
}
