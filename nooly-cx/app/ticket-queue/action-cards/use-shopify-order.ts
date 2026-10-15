"use client";

import { useEffect, useRef, useState } from "react";
import { fetchShopifyOrder, type ShopifyOrderPayload } from "../actions/get-shopify-order";
import type { Order } from "../_shared/shopify-order";
import { createTtlCache } from "@/lib/ttl-cache";

const orderCache = createTtlCache<ShopifyOrderPayload | null>(20_000);
/** Last server snapshot applied per order, so a client re-render does not clobber a newer fetch. */
const seededOrders = new Map<string, Order>();

export function seedShopifyOrderCache(
	orderId: string | null | undefined,
	payload: ShopifyOrderPayload | null,
) {
	const id = orderId?.trim();
	if (!id || !payload) return;
	if (seededOrders.get(id) === payload.order) return;
	seededOrders.set(id, payload.order);
	orderCache.set(id, payload);
}

export function useShopifyOrder(
	orderId: string | null | undefined,
	refreshKey?: string | null,
	options?: { fresh?: boolean },
): {
	order: Order | null;
	adminUrl: string | null;
	isLoading: boolean;
	error: string | null;
} {
	const fresh = options?.fresh ?? false;
	const id = orderId?.trim() ?? "";
	// A fresh read ignores the seeded snapshot so a reload cannot paint a
	// refund status from the last time this order was opened.
	const cached = id && !fresh ? orderCache.peek(id) : undefined;
	const [order, setOrder] = useState<Order | null>(cached?.order ?? null);
	const [adminUrl, setAdminUrl] = useState<string | null>(cached?.adminUrl ?? null);
	const [isLoading, setIsLoading] = useState(Boolean(id) && (fresh || !cached));
	const [error, setError] = useState<string | null>(null);
	const [seenOrder, setSeenOrder] = useState<Order | null>(cached?.order ?? null);
	const lastRefreshKey = useRef(refreshKey);

	if (!fresh && cached?.order && cached.order !== seenOrder) {
		setSeenOrder(cached.order);
		setOrder(cached.order);
		setAdminUrl(cached.adminUrl);
		setError(null);
		setIsLoading(false);
	}

	useEffect(() => {
		if (!id) {
			setOrder(null);
			setAdminUrl(null);
			setError(null);
			setIsLoading(false);
			return;
		}

		const refreshChanged = lastRefreshKey.current !== refreshKey;
		lastRefreshKey.current = refreshKey;
		// A page load always asks Shopify again so refund status is not the
		// seeded snapshot from the last time this order was opened.
		const bust = fresh || refreshChanged;
		const hit = orderCache.peek(id);
		if (hit && !bust) {
			setOrder(hit.order);
			setAdminUrl(hit.adminUrl);
			setError(null);
			setIsLoading(false);
			return;
		}

		let cancelled = false;
		if (!hit || fresh) setIsLoading(true);
		setError(null);

		orderCache
			.get(id, () => fetchShopifyOrder(id, bust), { bust })
			.then((payload) => {
				if (cancelled) return;
				setOrder(payload?.order ?? null);
				setAdminUrl(payload?.adminUrl ?? null);
				if (!payload) {
					setError("This Shopify order could not be loaded.");
				}
			})
			.catch((err: unknown) => {
				if (cancelled) return;
				setOrder(null);
				setAdminUrl(null);
				setError(
					err instanceof Error ? err.message : "This Shopify order could not be loaded.",
				);
			})
			.finally(() => {
				if (!cancelled) setIsLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [id, refreshKey, fresh]);

	return { order, adminUrl, isLoading, error };
}
