import { currentBrand } from "@/lib/workspace";

export function shopifyAdminOrderUrl(shopifyOrderId: string): string | null {
	const domain = currentBrand()?.shopifyShopDomain?.trim();
	if (!domain) return null;
	const id = shopifyOrderId.replace(/^gid:\/\/shopify\/Order\//, "");
	return `https://${domain}/admin/orders/${id}`;
}

export function shopifyAdminCustomerUrl(shopifyCustomerId: string): string | null {
	const domain = currentBrand()?.shopifyShopDomain?.trim();
	if (!domain) return null;
	const id = shopifyCustomerId.replace(/^gid:\/\/shopify\/Customer\//, "");
	if (!id) return null;
	return `https://${domain}/admin/customers/${id}`;
}
