export type TokenResponse = {
	access_token: string;
	refresh_token?: string;
	expires_in: number;
	scope?: string;
};

export async function tokenRequest(
	shop: string,
	params: Record<string, string>,
): Promise<TokenResponse> {
	const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams(params),
	});
	if (!res.ok) {
		const body = await res.text();
		throw new Error(`Shopify token request failed (${res.status}): ${body}`);
	}
	return (await res.json()) as TokenResponse;
}
