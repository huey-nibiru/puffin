export type ShopifyStoreApp = {
	id: string;
	title: string;
	handle: string;
	iconUrl: string | null;
};

const APP_ID = /^gid:\/\/shopify\/App\/[A-Za-z0-9_-]+$/;

/** Online Store is the channel this app already uses. It is not a choice. */
const DEFAULT_STORE_APP_HANDLES = new Set(["online_store"]);

export function isDefaultShopifyStoreApp(handle: string): boolean {
	return DEFAULT_STORE_APP_HANDLES.has(handle.trim().toLowerCase());
}

export function parseShopifyStoreApp(value: unknown): ShopifyStoreApp | null {
	if (!value || typeof value !== "object") return null;
	const record = value as Record<string, unknown>;
	const id = typeof record.id === "string" ? record.id.trim() : "";
	const title = typeof record.title === "string" ? record.title.trim() : "";
	const handle = typeof record.handle === "string" ? record.handle.trim() : "";
	const icon =
		typeof record.iconUrl === "string" ? record.iconUrl.trim() : "";
	if (
		!APP_ID.test(id) ||
		!title ||
		title.length > 255 ||
		!handle ||
		handle.length > 255 ||
		isDefaultShopifyStoreApp(handle)
	) {
		return null;
	}
	return {
		id,
		title,
		handle,
		iconUrl: icon.startsWith("https://") && icon.length <= 2000 ? icon : null,
	};
}
