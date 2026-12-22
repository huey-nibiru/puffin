import { currentBrand } from "@/lib/workspace";
import { getShopifyShopDomain, shopifyGraphQL } from "./client";

const RECHARGE_APP_ID = "294517";

const PRODUCT_BY_HANDLE = `#graphql
  query CheckoutProductByHandle($identifier: ProductIdentifierInput!) {
    product: productByIdentifier(identifier: $identifier) {
      id
      handle
      title
      variants(first: 5) {
        nodes {
          id
          title
        }
      }
      sellingPlanGroups(first: 10) {
        nodes {
          name
          appId
          sellingPlans(first: 10) {
            nodes {
              id
              name
              options
            }
          }
        }
      }
    }
  }
`;

const DRAFT_ORDER_CREATE = `#graphql
  mutation CreateOrderDraft($input: DraftOrderInput!) {
    draftOrderCreate(input: $input) {
      draftOrder {
        id
        name
        invoiceUrl
      }
      userErrors { field message }
    }
  }
`;

export type CheckoutProductKind = "flavor" | "pump";

export type CheckoutCatalogItem = {
	name: string;
	quantity: number;
	kind: CheckoutProductKind;
	shopifyHandle: string;
};

export type ResolvedCheckoutLine = {
	name: string;
	quantity: number;
	kind: CheckoutProductKind;
	productGid: string;
	variantGid: string;
	variantId: string;
	sellingPlanGid: string | null;
	sellingPlanId: string | null;
};

type SellingPlanNode = {
	id: string;
	name: string;
	options: string[] | null;
};

type SellingPlanGroupNode = {
	name: string;
	appId: string | null;
	sellingPlans: { nodes: SellingPlanNode[] };
};

type ProductNode = {
	id: string;
	handle: string;
	title: string;
	variants: { nodes: { id: string; title: string }[] };
	sellingPlanGroups: { nodes: SellingPlanGroupNode[] };
};

export function gidNumericId(gid: string): string {
	return gid.split("/").pop() ?? gid;
}

function pickQuarterlySellingPlan(
	groups: SellingPlanGroupNode[],
): SellingPlanNode | null {
	const rechargeFirst = [
		...groups.filter((group) => group.appId === RECHARGE_APP_ID),
		...groups,
	];
	for (const group of rechargeFirst) {
		for (const plan of group.sellingPlans.nodes) {
			const haystack =
				`${plan.name} ${(plan.options ?? []).join(" ")}`.toLowerCase();
			if (
				haystack.includes("3-month") ||
				haystack.includes("3 month") ||
				haystack.includes("every 3")
			) {
				return plan;
			}
		}
	}
	return rechargeFirst[0]?.sellingPlans.nodes[0] ?? null;
}

export async function resolveCheckoutLines(
	items: CheckoutCatalogItem[],
): Promise<ResolvedCheckoutLine[]> {
	const resolved = await Promise.all(
		items.map(async (item) => {
			const data = await shopifyGraphQL<{ product: ProductNode | null }>(
				PRODUCT_BY_HANDLE,
				{ identifier: { handle: item.shopifyHandle } },
			);
			const product = data.product;
			const variant = product?.variants.nodes[0];
			if (!product || !variant) {
				throw new Error(
					`${item.name} is not in the Shopify catalog (${item.shopifyHandle}).`,
				);
			}
			const sellingPlan = pickQuarterlySellingPlan(
				product.sellingPlanGroups.nodes,
			);
			return {
				name: item.name,
				quantity: item.quantity,
				kind: item.kind,
				productGid: product.id,
				variantGid: variant.id,
				variantId: gidNumericId(variant.id),
				sellingPlanGid: sellingPlan?.id ?? null,
				sellingPlanId: sellingPlan ? gidNumericId(sellingPlan.id) : null,
			} satisfies ResolvedCheckoutLine;
		}),
	);
	return resolved;
}

export async function createDraftOrderInvoiceUrl(
	lines: ResolvedCheckoutLine[],
	options: {
		note?: string;
		email?: string | null;
		shippingAddress?: {
			address1?: string | null;
			address2?: string | null;
			city?: string | null;
			provinceCode?: string | null;
			zip?: string | null;
			countryCode?: string | null;
			firstName?: string | null;
			lastName?: string | null;
		} | null;
	} = {},
): Promise<{ url: string; name: string; id: string }> {
	const shipping = options.shippingAddress;
	const data = await shopifyGraphQL<{
		draftOrderCreate: {
			draftOrder: {
				id: string;
				name: string;
				invoiceUrl: string | null;
			} | null;
			userErrors: { field: string[] | null; message: string }[];
		};
	}>(DRAFT_ORDER_CREATE, {
		input: {
			note: options.note ?? `Created from ${currentBrand()?.name ?? "support"}`,
			tags: [currentBrand()?.slug ?? "support"],
			lineItems: lines.map((line) => ({
				variantId: line.variantGid,
				quantity: line.quantity,
			})),
			...(options.email ? { email: options.email } : {}),
			...(shipping?.address1
				? {
						shippingAddress: {
							address1: shipping.address1,
							address2: shipping.address2 ?? undefined,
							city: shipping.city ?? undefined,
							provinceCode: shipping.provinceCode ?? undefined,
							zip: shipping.zip ?? undefined,
							countryCode: shipping.countryCode ?? "US",
							firstName: shipping.firstName ?? undefined,
							lastName: shipping.lastName ?? undefined,
						},
					}
				: {}),
		},
	});

	const errors = data.draftOrderCreate.userErrors;
	if (errors.length) {
		throw new Error(errors.map((error) => error.message).join("; "));
	}

	const draft = data.draftOrderCreate.draftOrder;
	if (!draft?.invoiceUrl) {
		throw new Error(
			"Shopify created the draft but did not return a checkout link.",
		);
	}

	return { url: draft.invoiceUrl, name: draft.name, id: draft.id };
}

function chargeDelayDays(isoDate: string): number {
	const first = new Date(`${isoDate}T00:00:00`);
	if (Number.isNaN(first.getTime())) return 0;
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	return Math.max(
		0,
		Math.round((first.getTime() - today.getTime()) / 86_400_000),
	);
}

/**
 * Shopify draft orders cannot create Recharge subscriptions. This URL adds
 * the selected variants to the store cart with Recharge's 3-month selling
 * plan and sends the customer to Shopify checkout.
 */
export async function buildRechargeCheckoutUrl(
	lines: ResolvedCheckoutLine[],
	options: { firstShipDate?: string | null } = {},
): Promise<string> {
	const shop = await getShopifyShopDomain();
	const params = new URLSearchParams();
	const firstShipDate = options.firstShipDate?.trim() || null;
	const delay = firstShipDate ? chargeDelayDays(firstShipDate) : 0;

	for (const line of lines) {
		params.append("items[][id]", line.variantId);
		params.append("items[][quantity]", String(line.quantity));
		if (line.kind === "flavor") {
			if (!line.sellingPlanId) {
				throw new Error(
					`${line.name} has no Recharge selling plan in Shopify.`,
				);
			}
			params.append("items[][selling_plan]", line.sellingPlanId);
			if (firstShipDate) {
				params.append("items[][properties][First ship date]", firstShipDate);
				if (delay > 0) {
					params.append("items[][properties][charge_delay]", String(delay));
				}
			}
		}
	}

	if (firstShipDate) {
		params.set("attributes[First ship date]", firstShipDate);
	}
	params.set("return_to", "/checkout");

	const addPath = `/cart/add?${params.toString()}`;
	return `https://${shop}/cart/clear?return_to=${encodeURIComponent(addPath)}`;
}
