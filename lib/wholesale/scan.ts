import { isShopifyConnected } from "@/lib/shopify/client";
import { refreshWholesaleFromShopify } from "./store";

export async function scanWholesaleCustomers(): Promise<{
	scanned: number;
	found: number;
}> {
	if (!(await isShopifyConnected())) {
		throw new Error("Connect a Shopify store before detecting wholesale accounts");
	}
	const state = await refreshWholesaleFromShopify();
	const scanned = state.customers.filter((row) => !row.wholesaleManual).length;
	const found = state.customers.filter((row) => row.wholesale === true).length;
	return { scanned, found };
}
