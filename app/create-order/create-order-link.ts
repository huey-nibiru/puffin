"use server";

import { auth } from "@/lib/auth";
import { currentBrand } from "@/lib/workspace";
import {
	buildRechargeCheckoutUrl,
	createDraftOrderInvoiceUrl,
	resolveCheckoutLines,
} from "@/lib/shopify/create-order";

export type OrderLinkItem = {
	id: string;
	handle: string;
	name: string;
	quantity: number;
	unitPrice: number;
	kind: "flavor" | "pump";
	shopifyHandle: string;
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
	customerEmail?: string | null;
	customerName?: string | null;
	shippingAddress?: {
		address1?: string | null;
		address2?: string | null;
		city?: string | null;
		provinceCode?: string | null;
		zip?: string | null;
	} | null;
};

export type CreateOrderLinkResult = {
	url: string | null;
	message: string;
	kind: "one_time" | "subscription" | null;
};

function draftNote(draft: OrderLinkDraft): string {
	const items = draft.items
		.map((item) => `${item.name} × ${item.quantity}`)
		.join(", ");
	const store = currentBrand()?.name ?? "support";
	return `Created from ${store}\n${items}`;
}

export async function createOrderLink(
	draft: OrderLinkDraft,
): Promise<CreateOrderLinkResult> {
	const session = await auth();
	if (!session?.shopConnected) {
		throw new Error("Unauthorized");
	}

	const items = draft.items.filter((item) => item.quantity > 0);
	if (!items.length) {
		return {
			url: null,
			kind: null,
			message: "Add at least one product before creating a link.",
		};
	}

	try {
		const lines = await resolveCheckoutLines(
			items.map((item) => ({
				name: item.name,
				quantity: item.quantity,
				kind: item.kind,
				shopifyHandle: item.shopifyHandle,
			})),
		);

		const flavors = lines.filter((line) => line.kind === "flavor");
		const useSubscription = draft.stockUp && flavors.length > 0;

		if (useSubscription) {
			const missingPlan = flavors.find((line) => !line.sellingPlanId);
			if (missingPlan) {
				return {
					url: null,
					kind: null,
					message: `${missingPlan.name} is not set up for Recharge auto-ship in Shopify.`,
				};
			}

			const url = await buildRechargeCheckoutUrl(lines, {
				firstShipDate: draft.firstShipDate,
			});
			return {
				url,
				kind: "subscription",
				message:
					"Recharge auto-ship (every 3 months) is selected. Send this checkout link to the customer.",
			};
		}

		const nameParts = (draft.customerName ?? "").trim().split(/\s+/);
		const { url, name } = await createDraftOrderInvoiceUrl(lines, {
			note: draftNote(draft),
			email: draft.customerEmail,
			shippingAddress: draft.shippingAddress
				? {
						...draft.shippingAddress,
						firstName: nameParts[0] ?? null,
						lastName: nameParts.slice(1).join(" ") || null,
						countryCode: "US",
					}
				: null,
		});
		const pumpOnlyWithStockUp = draft.stockUp && flavors.length === 0;
		return {
			url,
			kind: "one_time",
			message: pumpOnlyWithStockUp
				? `Shopify draft ${name} is ready. Auto-ship was skipped because the pump is not a Recharge subscription.`
				: `Shopify draft ${name} is ready. Send this checkout link to the customer.`,
		};
	} catch (err) {
		const message =
			err instanceof Error ? err.message : "Could not create the order link.";
		console.error("[createOrderLink]", err);
		return { url: null, kind: null, message };
	}
}
