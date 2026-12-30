import {
	getShopifyShopDomain,
	isShopifyConnected,
	shopifyGraphQL,
} from "@/lib/shopify/client";
import { currentWorkspaceId } from "@/lib/workspace";
import { daysAgoIso } from "./dates";
import {
	applySalesPlan,
	catalogFromShopify,
	localOperationsCatalog,
} from "./rules";
import { loadOpsState, savePlan } from "./store";
import type { OpsActor } from "./session";
import type {
	OpsIngredient,
	OpsState,
	OutboundOrder,
	SalesLine,
	ShopifyVariantImport,
} from "./types";

const PAGE = 100;
const MAX_PAGES = 200;

const VARIANTS_QUERY = `#graphql
  query OpsProductVariants($first: Int!, $after: String) {
    shop { name currencyCode }
    productVariants(first: $first, after: $after) {
      nodes {
        id
        title
        sku
        inventoryQuantity
        product { id title vendor status }
        inventoryItem { unitCost { amount } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const SALES_QUERY = `#graphql
  query OpsSalesOrders($first: Int!, $after: String, $query: String!) {
    orders(first: $first, after: $after, query: $query) {
      nodes {
        id
        cancelledAt
        test
        lineItems(first: 100) {
          nodes {
            currentQuantity
            variant { id }
          }
          pageInfo { hasNextPage endCursor }
        }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const LINE_ITEMS_QUERY = `#graphql
  query OpsOrderLineItems($id: ID!, $after: String) {
    order(id: $id) {
      lineItems(first: 100, after: $after) {
        nodes {
          currentQuantity
          variant { id }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const VARIANT_ADMIN_QUERY = `#graphql
  query OpsVariantAdmin($id: ID!) {
    productVariant(id: $id) {
      id
      product { id }
    }
  }
`;

const OUTBOUND_QUERY = `#graphql
  query OpsOutboundOrders($first: Int!, $after: String, $query: String!) {
    orders(first: $first, after: $after, query: $query) {
      nodes {
        name
        createdAt
        displayFulfillmentStatus
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

type PageInfo = { hasNextPage: boolean; endCursor: string | null };

type VariantNode = {
	id: string;
	title: string | null;
	sku: string | null;
	inventoryQuantity: number | null;
	product: {
		id: string | null;
		title: string | null;
		vendor: string | null;
		status: string | null;
	} | null;
	inventoryItem: { unitCost: { amount: string } | null } | null;
};

type SalesOrderNode = {
	id?: string;
	cancelledAt: string | null;
	test: boolean;
	lineItems: {
		nodes: Array<{
			currentQuantity: number | null;
			variant: { id: string } | null;
		}>;
		pageInfo: PageInfo;
	};
};

async function requireShop() {
	if (!(await isShopifyConnected())) {
		throw new Error("This workspace has no Shopify store connected");
	}
}

type ShopifyCatalog = {
	variants: ShopifyVariantImport[];
	shopName: string;
	currency: string;
};

const catalogCache = new Map<
	string,
	{ at: number; catalog: ShopifyCatalog }
>();
const CATALOG_TTL_MS = 30_000;

async function fetchShopifyCatalog(): Promise<ShopifyCatalog> {
	const variants: ShopifyVariantImport[] = [];
	let after: string | null = null;
	let shopName = "";
	let currency = "";
	for (let page = 0; page < MAX_PAGES; page++) {
		const data: {
			shop: { name: string; currencyCode: string };
			productVariants: { nodes: VariantNode[]; pageInfo: PageInfo };
		} = await shopifyGraphQL(VARIANTS_QUERY, { first: PAGE, after });
		shopName = data.shop?.name || shopName;
		currency = data.shop?.currencyCode || currency;
		for (const node of data.productVariants.nodes) {
			variants.push({
				id: node.id,
				productId: node.product?.id || "",
				title: node.title || "Default Title",
				sku: node.sku || "",
				inventoryQuantity: node.inventoryQuantity ?? 0,
				productTitle: node.product?.title || "Untitled",
				vendor: node.product?.vendor || "Unassigned",
				status: node.product?.status || "",
				unitCost: +(node.inventoryItem?.unitCost?.amount || 0),
			});
		}
		if (!data.productVariants.pageInfo.hasNextPage) break;
		after = data.productVariants.pageInfo.endCursor;
		if (!after) break;
	}
	return { variants, shopName, currency };
}

async function shopifyCatalog(
	cacheKey: string,
	refresh = false,
): Promise<ShopifyCatalog> {
	const cached = catalogCache.get(cacheKey);
	if (!refresh && cached && Date.now() - cached.at < CATALOG_TTL_MS) {
		return cached.catalog;
	}
	const catalog = await fetchShopifyCatalog();
	catalogCache.set(cacheKey, { at: Date.now(), catalog });
	return catalog;
}

export async function withLiveShopifyInventory(
	saved: OpsState,
	options?: { refreshShopify?: boolean },
): Promise<OpsState> {
	if (!saved.sync.shopConnected) {
		const local = localOperationsCatalog(saved);
		return { ...saved, ...local };
	}
	const cacheKey = `${currentWorkspaceId() || "workspace"}:${saved.sync.shopDomain || "shop"}`;
	const catalog = await shopifyCatalog(cacheKey, options?.refreshShopify);
	const live = catalogFromShopify({
		variants: catalog.variants,
		ings: saved.ings,
		flavors: saved.flavors,
		sups: saved.sups,
		cfg: saved.cfg,
		pos: saved.pos,
		shopName: catalog.shopName,
		currency: catalog.currency,
	});
	return {
		...saved,
		ings: live.ings,
		flavors: live.flavors,
		sups: live.sups,
		cfg: live.cfg,
		sync: {
			...saved.sync,
			lastImportedAt: new Date().toISOString(),
		},
	};
}

export async function importShopifyCatalog(me: OpsActor): Promise<{
	state: OpsState;
	imported: number;
}> {
	await requireShop();
	const state = await loadOpsState(me, { refreshShopify: true });
	const imported = Object.values(state.ings).filter(
		(item) => item.shopifyVariantId,
	).length;
	return { state, imported };
}

async function remainingLineItems(
	orderId: string,
	pageInfo: PageInfo,
): Promise<SalesLine[]> {
	const extra: SalesLine[] = [];
	let after = pageInfo.endCursor;
	let more = pageInfo.hasNextPage;
	for (let page = 0; more && page < MAX_PAGES; page++) {
		const data: {
			order: {
				lineItems: {
					nodes: Array<{
						currentQuantity: number | null;
						variant: { id: string } | null;
					}>;
					pageInfo: PageInfo;
				};
			} | null;
		} = await shopifyGraphQL(LINE_ITEMS_QUERY, { id: orderId, after });
		const connection = data.order?.lineItems;
		if (!connection) break;
		for (const line of connection.nodes) {
			extra.push({
				cancelledAt: null,
				test: false,
				variantId: line.variant?.id ?? null,
				quantity: line.currentQuantity ?? 0,
			});
		}
		more = connection.pageInfo.hasNextPage;
		after = connection.pageInfo.endCursor;
	}
	return extra;
}

export async function fillSalesPlan(me: OpsActor): Promise<OpsState> {
	await requireShop();
	const since = daysAgoIso(30);
	const lines: SalesLine[] = [];
	let after: string | null = null;
	for (let page = 0; page < MAX_PAGES; page++) {
		const data: {
			orders: { nodes: SalesOrderNode[]; pageInfo: PageInfo };
		} = await shopifyGraphQL(SALES_QUERY, {
			first: 40,
			after,
			query: `created_at:>=${since}`,
		});
		for (const order of data.orders.nodes) {
			for (const line of order.lineItems.nodes) {
				lines.push({
					cancelledAt: order.cancelledAt,
					test: Boolean(order.test),
					variantId: line.variant?.id ?? null,
					quantity: line.currentQuantity ?? 0,
				});
			}
			if (order.lineItems.pageInfo.hasNextPage && order.id) {
				const extra = await remainingLineItems(
					order.id,
					order.lineItems.pageInfo,
				);
				for (const line of extra) {
					lines.push({
						...line,
						cancelledAt: order.cancelledAt,
						test: Boolean(order.test),
					});
				}
			}
		}
		if (!data.orders.pageInfo.hasNextPage) break;
		after = data.orders.pageInfo.endCursor;
		if (!after) break;
	}
	const current = await loadOpsState(me);
	await savePlan(applySalesPlan(current.flavors, lines));
	return loadOpsState(me);
}

export async function loadOutboundOrders(): Promise<{
	list: OutboundOrder[];
	more: boolean;
}> {
	await requireShop();
	const list: OutboundOrder[] = [];
	let after: string | null = null;
	let more = false;
	for (let page = 0; page < MAX_PAGES; page++) {
		const data: {
			orders: {
				nodes: Array<{
					name: string;
					createdAt: string;
					displayFulfillmentStatus: string;
				}>;
				pageInfo: PageInfo;
			};
		} = await shopifyGraphQL(OUTBOUND_QUERY, {
			first: PAGE,
			after,
			query:
				"status:open AND (fulfillment_status:unfulfilled OR fulfillment_status:partial)",
		});
		list.push(...data.orders.nodes);
		more = data.orders.pageInfo.hasNextPage;
		if (!more) break;
		after = data.orders.pageInfo.endCursor;
		if (!after) break;
	}
	return { list, more };
}

function numericId(value: string | null | undefined): string | null {
	const id = value?.split("/").pop()?.trim() ?? "";
	return /^\d+$/.test(id) ? id : null;
}

export function shopifyVariantIdForItem(
	itemId: string,
	item?: OpsIngredient,
): string | null {
	return (
		numericId(item?.shopifyVariantId) ||
		(/^v\d+$/.test(itemId) ? itemId.slice(1) : null)
	);
}

export function shopifyAdminVariantUrl(
	shopDomain: string,
	productId: string,
	variantId: string,
): string {
	return `https://${shopDomain}/admin/products/${productId}/variants/${variantId}`;
}

export async function shopifyAdminUrlForItem(
	state: OpsState,
	itemId: string,
): Promise<string> {
	await requireShop();
	const domain = state.sync.shopDomain || (await getShopifyShopDomain());
	const item = state.ings[itemId];
	const variantId = shopifyVariantIdForItem(itemId, item);
	if (!variantId) {
		throw new Error("This item is not linked to a Shopify product");
	}
	let productId = numericId(item?.shopifyProductId);
	if (!productId) {
		const data: {
			productVariant: { id: string; product: { id: string } | null } | null;
		} = await shopifyGraphQL(VARIANT_ADMIN_QUERY, {
			id: `gid://shopify/ProductVariant/${variantId}`,
		});
		productId = numericId(data.productVariant?.product?.id);
	}
	if (!productId) {
		throw new Error("Shopify did not return a product for this item");
	}
	return shopifyAdminVariantUrl(domain, productId, variantId);
}

export async function shopifyAdminUrlForPo(
	state: OpsState,
	poId: string,
): Promise<string> {
	const po = state.pos[poId];
	if (!po) throw new Error("Purchase order not found");
	const itemId = po.lines.find((line) =>
		shopifyVariantIdForItem(line.ing, state.ings[line.ing]),
	)?.ing;
	if (!itemId) {
		throw new Error("This purchase order has no Shopify items");
	}
	return shopifyAdminUrlForItem(state, itemId);
}
