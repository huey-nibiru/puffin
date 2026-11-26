/** Turns a store name or admin URL into a *.myshopify.com domain. */
export function toShopDomain(input: string): string | null {
	let value = input.trim().toLowerCase();
	value = value.replace(/^https?:\/\//, "");
	value = value.split("/")[0] ?? "";
	value = value.replace(/\.$/, "");
	if (!value) return null;

	if (value.endsWith(".myshopify.com")) {
		return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(value) ? value : null;
	}

	const handle = value.split(".")[0] ?? "";
	if (!/^[a-z0-9][a-z0-9-]*$/.test(handle)) return null;
	return `${handle}.myshopify.com`;
}
