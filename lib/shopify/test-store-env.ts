import { isShopDomain } from "./frame";

/** Local test mode: the env store gets its own connected workspace. */
export function shopifyTestStoreDomain(): string | null {
	if (process.env.NODE_ENV === "production") return null;
	const shop = process.env.SHOPIFY_SHOP_DOMAIN?.trim().toLowerCase() ?? "";
	if (!isShopDomain(shop)) return null;
	if (!process.env.SHOPIFY_CLIENT_ID?.trim()) return null;
	if (!process.env.SHOPIFY_CLIENT_SECRET?.trim()) return null;
	return shop;
}
