"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type ShopifyGlobal = {
	idToken?: () => Promise<string>;
};

const ATTEMPT_KEY = "puffin-shopify-session-attempt";

/** When the desk is open inside Shopify admin, exchange the session token. */
export function ShopifyEmbeddedSession({
	needsShopSession,
}: {
	needsShopSession: boolean;
}) {
	const router = useRouter();
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!needsShopSession) {
			sessionStorage.removeItem(ATTEMPT_KEY);
			return;
		}
		let cancelled = false;
		void (async () => {
			const shopify = await waitForAppBridge();
			if (cancelled) return;
			if (!shopify?.idToken) {
				setError("Shopify didn't hand this page a session. Open Puffin again from the store admin.");
				return;
			}
			const failure = await exchangeSession(shopify);
			if (cancelled) return;
			if (failure) {
				setError(failure);
				return;
			}
			if (sessionStorage.getItem(ATTEMPT_KEY) === "1") {
				setError(
					"The shop connected, but this browser didn't keep the session inside Shopify. Reload Puffin from the store admin.",
				);
				return;
			}
			sessionStorage.setItem(ATTEMPT_KEY, "1");
			if (window.location.pathname === "/") {
				const current = new URL(window.location.href);
				const next = new URL("/main", current.origin);
				const host = current.searchParams.get("host");
				const shop = current.searchParams.get("shop");
				if (host) next.searchParams.set("host", host);
				if (shop) next.searchParams.set("shop", shop);
				window.location.replace(next.toString());
				return;
			}
			router.refresh();
		})();
		return () => {
			cancelled = true;
		};
	}, [needsShopSession, router]);

	if (!error) return null;
	return (
		<div className="fixed inset-x-0 bottom-8 z-50 flex justify-center px-6">
			<p className="max-w-sm rounded-2xl bg-[#171513] px-4 py-3 text-center text-sm leading-6 text-white">
				{error}
			</p>
		</div>
	);
}

async function exchangeSession(shopify: ShopifyGlobal): Promise<string | null> {
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			const idToken = await shopify.idToken?.();
			if (!idToken) return "Shopify didn't hand this page a session.";
			const response = await fetch("/api/shopify/session", {
				method: "POST",
				credentials: "include",
				headers: { Authorization: `Bearer ${idToken}` },
			});
			if (response.ok) return null;
			if (response.status === 401 && attempt === 0) continue;
			const body = (await response.json().catch(() => null)) as { error?: string } | null;
			return body?.error || "Shopify connection failed";
		} catch {
			return "Could not reach Puffin to finish connecting this shop.";
		}
	}
	return "Shopify connection failed";
}

function waitForAppBridge(): Promise<ShopifyGlobal | null> {
	return new Promise((resolve) => {
		const started = Date.now();
		const tick = () => {
			const shopify = (window as Window & { shopify?: ShopifyGlobal }).shopify;
			if (shopify?.idToken) {
				resolve(shopify);
				return;
			}
			if (Date.now() - started > 8000) {
				resolve(shopify ?? null);
				return;
			}
			window.setTimeout(tick, 100);
		};
		tick();
	});
}
