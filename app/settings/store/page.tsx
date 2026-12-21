import { unscopedQuery } from "@/db";
import { auth } from "@/lib/auth";
import { StoresManager, type ManagedStore } from "./stores-manager";

export default async function StorePage() {
	const session = await auth();
	const stores = session?.user?.id ? await storesForUser(session.user.id) : [];
	return <StoresManager stores={stores} activeStoreId={session?.activeWorkspaceId ?? null} />;
}

async function storesForUser(userId: string): Promise<ManagedStore[]> {
	const rows = await unscopedQuery<{
		id: string;
		domain: string;
		has_token: boolean;
		has_refresh: boolean;
		created_at: Date;
	}>(
		`SELECT w.id,
		        w.shopify_shop_domain AS domain,
		        (w.shopify_access_token IS NOT NULL) AS has_token,
		        (w.shopify_refresh_token IS NOT NULL) AS has_refresh,
		        w.created_at
		 FROM workspaces w
		 INNER JOIN memberships m ON m.workspace_id = w.id
		 WHERE m.user_id = $1
		   AND m.role = 'admin'
		   AND m.status = 'active'
		   AND w.shopify_shop_domain IS NOT NULL
		 ORDER BY w.created_at`,
		[userId],
	);
	return rows.map((row) => {
		const domain = row.domain.trim().toLowerCase();
		const connected = row.has_token || row.has_refresh;
		return {
			id: row.id,
			handle: domain.replace(/\.myshopify\.com$/, ""),
			domain,
			status: connected ? "connected" : "reconnect",
		};
	});
}
