export function isShopDomain(value: string | null | undefined): value is string {
	return Boolean(value && /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(value));
}
