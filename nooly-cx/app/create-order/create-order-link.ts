"use server";

import { auth } from "@/lib/auth";

export type OrderLinkItem = {
	id: string;
	handle: string;
	name: string;
	quantity: number;
	unitPrice: number;
	kind: "flavor" | "pump";
	shopifyProductId: string | null;
	shopifyVariantId: string | null;
};

export type OrderLinkDraft = {
	items: OrderLinkItem[];
	stockUp: boolean;
	firstShipDate: string | null;
	bottleCount: number;
	discountPercent: number;
	bottlesSubtotal: number;
	discountAmount: number;
	pumpTotal: number;
	total: number;
};

export type CreateOrderLinkResult = {
	url: string | null;
	message: string;
	draft: OrderLinkDraft;
};

/**
 * Builds a customer checkout / draft-order URL.
 * Shopify Admin API wiring goes here — the draft payload is already shaped
 * for line items, selling plan (Stock Up / every 3 months), and pump add-on.
 */
export async function createOrderLink(
	draft: OrderLinkDraft,
): Promise<CreateOrderLinkResult> {
	const session = await auth();
	if (!session?.hasAccess) {
		throw new Error("Unauthorized");
	}

	// TODO: create a Shopify draft order or checkout from `draft` and return its invoice URL.
	return {
		url: null,
		draft,
		message:
			"Shopify is not connected yet. This order draft is ready to turn into a customer link once the store is linked.",
	};
}
