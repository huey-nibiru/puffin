"use client";

import { useEffect, useState } from "react";
import { fetchShopifyOrder } from "./get-shopify-order";
import type { Order } from "./shopify-order";

export function useShopifyOrder(
	orderId: string | null | undefined,
	refreshKey?: string | null,
): {
	order: Order | null;
	adminUrl: string | null;
	isLoading: boolean;
	error: string | null;
} {
	const [order, setOrder] = useState<Order | null>(null);
	const [adminUrl, setAdminUrl] = useState<string | null>(null);
	const [isLoading, setIsLoading] = useState(Boolean(orderId?.trim()));
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const id = orderId?.trim() ?? "";
		if (!id) {
			setOrder(null);
			setAdminUrl(null);
			setError(null);
			setIsLoading(false);
			return;
		}

		let cancelled = false;
		setIsLoading(true);
		setError(null);

		fetchShopifyOrder(id)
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
	}, [orderId, refreshKey]);

	return { order, adminUrl, isLoading, error };
}
