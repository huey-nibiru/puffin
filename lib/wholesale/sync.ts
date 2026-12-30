import { isShopifyConnected } from "@/lib/shopify/client";
import { csvCustomerId } from "./rules";
import {
	findCustomerByEmail,
	getCustomerByExternalId,
	setSyncState,
	upsertShopifyCustomer,
} from "./store";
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

export async function applyCustomerWebhook(payload: {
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
	const shopifyId = payload.id != null ? String(payload.id) : null;
	const email = payload.email?.trim().toLowerCase() || "";
	if (!email && !shopifyId) return;
	const address = payload.default_address;
	await upsertShopifyCustomer({
		email: email || `${shopifyId}@shopify.invalid`,
		shopifyCustomerId: shopifyId,
		name:
			address?.company ||
			`${payload.first_name ?? ""} ${payload.last_name ?? ""}`.trim() ||
			email,
		company: address?.company || "",
		tags: payload.tags || "",
		orders: Number(payload.orders_count) || 0,
		spent: Number(payload.total_spent) || 0,
		area: address?.city || "",
		address: [address?.address1, address?.city, address?.province_code]
			.filter(Boolean)
			.join(", "),
		source: "Shopify sync",
	});
}

export async function applyOrderWebhook(payload: {
	name?: string | null;
	total_price?: string | number | null;
	email?: string | null;
	customer?: {
		id?: number | string;
		email?: string | null;
	} | null;
}): Promise<void> {
	const email =
		payload.customer?.email?.trim().toLowerCase() ||
		payload.email?.trim().toLowerCase() ||
		"";
	const shopifyId =
		payload.customer?.id != null ? String(payload.customer.id) : null;
	const existing =
		(email ? await findCustomerByEmail(email) : null) ??
		(shopifyId ? await getCustomerByExternalId(csvCustomerId(email)) : null) ??
		(shopifyId
			? await getCustomerByExternalId(shopifyId)
			: null);
	const orderName = payload.name || "";
	const prevIds = existing?.orderIds ?? [];
	const already = orderName ? prevIds.includes(orderName) : false;
	const nextIds = orderName
		? [...new Set([...prevIds, orderName])].slice(-200)
		: prevIds;
	const spent = already
		? existing?.spent || 0
		: (existing?.spent || 0) + (Number(payload.total_price) || 0);
	await upsertShopifyCustomer({
		email: email || existing?.email || `${shopifyId}@shopify.invalid`,
		shopifyCustomerId: shopifyId ?? existing?.shopifyCustomerId,
		name: existing?.name,
		company: existing?.company,
		tags: existing?.tags,
		orders: nextIds.length || existing?.orders || 0,
		orderIds: nextIds,
		spent,
		area: existing?.area,
		address: existing?.address,
		source: existing?.source || "Shopify sync",
	});
}

export type { WholesaleCustomer };
