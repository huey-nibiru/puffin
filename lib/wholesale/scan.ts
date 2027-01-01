import { isShopifyConnected } from "@/lib/shopify/client";
import { isShopifyWholesaleCustomer } from "./rules";
import { refreshWholesaleFromShopify } from "./store";

export async function scanWholesaleCustomers(): Promise<{
	scanned: number;
	found: number;
}> {
	if (!(await isShopifyConnected())) {
		throw new Error("Connect a Shopify store before detecting wholesale accounts");
	}
	const state = await refreshWholesaleFromShopify();
	const companies = state.customers.filter(isShopifyWholesaleCustomer);
	const scanned = companies.length;
	const found = companies.filter((row) => row.wholesale === true).length;
	return { scanned, found };
}
