"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

type ShopifyGlobal = {
	idToken?: () => Promise<string>;
};

/** When the desk is open inside Shopify admin, exchange the session token. */
export function ShopifyEmbeddedSession() {
	const router = useRouter();

	useEffect(() => {
		const shopify = (window as Window & { shopify?: ShopifyGlobal }).shopify;
		if (!shopify?.idToken) return;
		let cancelled = false;
		void (async () => {
			try {
				const idToken = await shopify.idToken?.();
				if (!idToken || cancelled) return;
				const response = await fetch("/api/shopify/session", {
					method: "POST",
					headers: { Authorization: `Bearer ${idToken}` },
				});
				if (!cancelled && response.ok) router.refresh();
			} catch {
				// App Bridge retries when the session route answers 401.
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [router]);

	return null;
}
