"use server";

import { revalidatePath } from "next/cache";
import { unscopedQuery } from "@/db";
import { auth } from "@/lib/auth";
import { forgetShopConnection } from "@/lib/store-access";
import { forgetWorkspaceBrand } from "@/lib/workspace";

/** Unlinks a Shopify store from a desk this admin belongs to. The desk stays. */
export async function removeStore(workspaceId: string): Promise<{ error?: string }> {
	const session = await auth();
	if (!session?.user?.id) return { error: "Sign in again." };
	const [membership] = await unscopedQuery<{ id: string }>(
		`SELECT m.workspace_id AS id
		 FROM memberships m
		 WHERE m.workspace_id = $1
		   AND m.user_id = $2
		   AND m.role = 'admin'
		   AND m.status = 'active'
		 LIMIT 1`,
		[workspaceId, session.user.id],
	);
	if (!membership) return { error: "You can't remove that store." };

	const [shop] = await unscopedQuery<{ domain: string | null }>(
		`SELECT shopify_shop_domain AS domain FROM workspaces WHERE id = $1`,
		[workspaceId],
	);
	await unscopedQuery(
		`UPDATE workspaces
		 SET shopify_shop_domain = NULL,
		     shopify_access_token = NULL,
		     shopify_refresh_token = NULL,
		     shopify_scope = NULL,
		     shopify_token_expires_at = NULL,
		     updated_at = now()
		 WHERE id = $1`,
		[workspaceId],
	);
	if (shop?.domain) {
		await unscopedQuery(`DELETE FROM stores WHERE account_id = $1 AND domain = $2`, [
			workspaceId,
			shop.domain,
		]);
	}
	forgetWorkspaceBrand(workspaceId);
	forgetShopConnection(workspaceId);
	revalidatePath("/settings/store");
	revalidatePath("/onboarding/getting-started");
	revalidatePath("/home");
	return {};
}
