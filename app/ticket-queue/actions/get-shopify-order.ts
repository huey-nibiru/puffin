"use server";

import { auth } from "@/lib/auth";
import { getOrderById } from "@/lib/shopify/orders";
import { shopifyAdminOrderUrl } from "../_shared/shopify-admin-url";
import { toOrder, type Order } from "../_shared/shopify-order";

export type ShopifyOrderPayload = {
	order: Order;
	adminUrl: string | null;
};

export async function fetchShopifyOrder(
	orderId: string,
	bust = false,
): Promise<ShopifyOrderPayload | null> {
	const session = await auth();
	if (!session?.user) return null;

	const trimmed = orderId.trim();
	if (!trimmed) return null;

	const shopifyOrder = await getOrderById(trimmed, { bust });
	if (!shopifyOrder) return null;

	return {
		order: toOrder(shopifyOrder),
		adminUrl: shopifyAdminOrderUrl(shopifyOrder.shopifyOrderId),
	};
}
