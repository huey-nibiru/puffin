import { isShopifyConnected } from "@/lib/shopify/client";
import { setSyncState } from "./store";
import type { WholesaleCustomer } from "./types";

export async function syncShopifyWholesale(): Promise<{
	customers: number;
	orders: number;
}> {
	if (!(await isShopifyConnected())) {
		throw new Error("Connect a Shopify store before syncing");
	}
	await setSyncState({ status: "syncing", lastError: null });
	try {
		const { refreshWholesaleFromShopify } = await import("./store");
		const state = await refreshWholesaleFromShopify();
		await setSyncState({
			status: "idle",
			lastError: null,
			lastSyncedAt: new Date(),
		});
		return {
			customers: state.customers.filter((row) => row.wholesale === true).length,
			orders: state.customers.reduce((sum, row) => sum + row.orders, 0),
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		await setSyncState({ status: "error", lastError: message });
		throw error;
	}
}

export async function applyCustomerWebhook(_payload: {
	id?: number | string;
	email?: string | null;
	first_name?: string | null;
	last_name?: string | null;
	tags?: string | null;
	orders_count?: number | null;
	total_spent?: string | number | null;
	default_address?: {
		company?: string | null;
		address1?: string | null;
		city?: string | null;
		province_code?: string | null;
	} | null;
}): Promise<void> {
	// Wholesale accounts come from Shopify companies on the connected store.
}

export async function applyOrderWebhook(_payload: {
	name?: string | null;
	total_price?: string | number | null;
	email?: string | null;
	customer?: {
		id?: number | string;
		email?: string | null;
	} | null;
}): Promise<void> {
	// Order webhooks do not add retail customers to the wholesale list.
}

export type { WholesaleCustomer };
