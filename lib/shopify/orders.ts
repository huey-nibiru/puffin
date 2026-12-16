import { createTtlCache } from "@/lib/ttl-cache";
import { isShopifyConnected, shopifyGraphQL } from "./client";
import { orderDisplayTotal } from "./order-display-total";

const ORDER_FIELDS = `#graphql
  id
  name
  email
  phone
  displayFinancialStatus
  displayFulfillmentStatus
  createdAt
  cancelledAt
  totalPriceSet { shopMoney { amount currencyCode } }
  currentTotalPriceSet { shopMoney { amount currencyCode } }
  totalRefundedSet { shopMoney { amount } }
  refunds(first: 20) {
    createdAt
    totalRefundedSet { shopMoney { amount } }
    transactions(first: 10) {
      nodes {
        kind
        status
        amountSet { shopMoney { amount } }
      }
    }
    refundLineItems(first: 50) {
      nodes {
        quantity
        restockType
        lineItem { id }
      }
    }
  }
  tags
  risk {
    recommendation
  }
  shippingAddress {
    address1
    address2
    city
    provinceCode
    zip
  }
  discountCodes
  totalDiscountsSet { shopMoney { amount currencyCode } }
  currentTotalDiscountsSet { shopMoney { amount currencyCode } }
  discountApplications(first: 10) {
    edges {
      node {
        __typename
        ... on DiscountCodeApplication {
          code
          targetType
          value {
            __typename
            ... on MoneyV2 { amount currencyCode }
            ... on PricingPercentageValue { percentage }
          }
        }
      }
    }
  }
  shippingLine {
    title
    originalPriceSet { shopMoney { amount currencyCode } }
    discountedPriceSet { shopMoney { amount currencyCode } }
  }
  lineItems(first: 100) {
    edges {
      node {
        id
        title
        name
        sku
        quantity
        currentQuantity
        refundableQuantity
        image { url }
        originalUnitPriceSet { shopMoney { amount currencyCode } }
        discountedTotalSet { shopMoney { amount currencyCode } }
        priceAfterAllDiscountsBeforeTaxesSet { shopMoney { amount currencyCode } }
        taxLines(first: 10) { priceSet { shopMoney { amount } } }
        customAttributes { key value }
      }
    }
  }
`;

const ORDERS_BY_QUERY = `#graphql
  query OrdersByQuery($first: Int!, $query: String!) {
    orders(first: $first, query: $query, sortKey: CREATED_AT, reverse: true) {
      edges {
        node {
          ${ORDER_FIELDS}
        }
      }
    }
  }
`;

/** Enough for the customer-profile sidebar; skips images, attributes, fulfillments. */
const ORDER_HISTORY_FIELDS = `#graphql
  id
  name
  email
  phone
  displayFinancialStatus
  displayFulfillmentStatus
  createdAt
  cancelledAt
  discountCodes
  totalDiscountsSet { shopMoney { amount currencyCode } }
  totalPriceSet { shopMoney { amount currencyCode } }
  totalRefundedSet { shopMoney { amount } }
  refunds(first: 8) {
    createdAt
    totalRefundedSet { shopMoney { amount } }
  }
  tags
  risk {
    recommendation
  }
  shippingAddress {
    address1
    address2
    city
    provinceCode
    zip
  }
  lineItems(first: 25) {
    edges {
      node {
        name
        quantity
        originalUnitPriceSet { shopMoney { amount currencyCode } }
        discountedTotalSet { shopMoney { amount currencyCode } }
      }
    }
  }
`;

const ORDERS_BY_QUERY_HISTORY = `#graphql
  query OrdersByQueryHistory($first: Int!, $query: String!) {
    orders(first: $first, query: $query, sortKey: CREATED_AT, reverse: true) {
      edges {
        node {
          ${ORDER_HISTORY_FIELDS}
        }
      }
    }
  }
`;

const FULFILLMENT_FIELDS = `#graphql
  fulfillments(first: 10) {
    displayStatus
    status
    deliveredAt
    estimatedDeliveryAt
    trackingInfo(first: 10) {
      company
      number
      url
    }
  }
`;

const ORDER_BY_ID = `#graphql
  query OrderById($id: ID!) {
    order(id: $id) {
      ${ORDER_FIELDS}
      ${FULFILLMENT_FIELDS}
    }
  }
`;

const ORDER_SUMMARIES_BY_IDS = `#graphql
  query OrderSummariesByIds($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Order {
        id
        totalPriceSet { shopMoney { amount } }
        currentTotalPriceSet { shopMoney { amount } }
        currentSubtotalLineItemsQuantity
      }
    }
  }
`;

const ORDER_IDS_BY_NAME = `#graphql
  query OrderIdsByName($query: String!) {
    orders(first: 10, query: $query) {
      edges {
        node {
          id
          name
        }
      }
    }
  }
`;

export type ShopifyLineItemAttribute = {
	key: string;
	value: string;
};

export type ShopifyLineItem = {
	id: string | null;
	title: string | null;
	name: string;
	sku: string | null;
	quantity: number;
	/** Units still ordered, excluding refunded and removed units. */
	currentQuantity: number;
	/** Units refunded without being canceled off the order. */
	refundedQuantity: number;
	refundableQuantity: number;
	price: string | null;
	discountedTotal: string | null;
	/** Merchandise total after every discount, including discount codes. Excludes tax and already-refunded units. */
	amountAfterDiscounts: string | null;
	/** Tax charged on the line, including tax on already-refunded units. */
	taxAmount: string | null;
	imageUrl: string | null;
	currencyCode: string | null;
	customAttributes: ShopifyLineItemAttribute[];
};

export type ShopifyShippingAddress = {
	address1: string | null;
	address2: string | null;
	city: string | null;
	provinceCode: string | null;
	zip: string | null;
};

export type ShopifyRefund = {
	createdAt: Date;
	/** Money Shopify has settled on this refund. */
	amount: number;
	/** Money still sitting on a pending refund transaction. */
	pendingAmount: number;
};

export type ShopifyDiscountCode = {
	code: string;
	amount: string | null;
	percentage: number | null;
	targetType: string | null;
};

export type ShopifyShippingLine = {
	title: string;
	price: string | null;
	originalPrice: string | null;
	discountedPrice: string | null;
	currencyCode: string | null;
};

export type ShopifyTrackingInfo = {
	company: string | null;
	number: string | null;
	url: string | null;
};

export type ShopifyFulfillment = {
	displayStatus: string | null;
	status: string | null;
	deliveredAt: Date | null;
	estimatedDeliveryAt: Date | null;
	tracking: ShopifyTrackingInfo[];
};

export type ShopifyOrder = {
	shopifyOrderId: string;
	orderName: string;
	email: string;
	phone: string | null;
	financialStatus: string | null;
	fulfillmentStatus: string | null;
	displayFulfillmentStatus: string | null;
	currencyCode: string;
	shippingAddress: ShopifyShippingAddress | null;
	shippingLine: ShopifyShippingLine | null;
	discountCodes: ShopifyDiscountCode[];
	totalDiscounts: string | null;
	currentTotalDiscounts: string | null;
	total: string | null;
	currentTotal: string | null;
	refundedAmount: string | null;
	refunds: ShopifyRefund[];
	tags: string[];
	lineItems: ShopifyLineItem[];
	shopifyCreatedAt: Date;
	cancelledAt: Date | null;
	riskRecommendation: string | null;
	fulfillments: ShopifyFulfillment[];
};

const SHOPIFY_TTL_MS = 60_000;
const orderByIdCache = createTtlCache<ShopifyOrder | null>(SHOPIFY_TTL_MS, 150);
const ordersByEmailCache = createTtlCache<ShopifyOrder[]>(SHOPIFY_TTL_MS, 80);
const orderSummaryCache = createTtlCache<OrderListSummary | null>(SHOPIFY_TTL_MS, 250);

export type OrderListSummary = {
	total: number | null;
	itemCount: number;
};

export { orderDisplayTotal } from "./order-display-total";

interface ShopifyTrackingInfoNode {
	company: string | null;
	number: string | null;
	url: string | null;
}

interface ShopifyFulfillmentNode {
	displayStatus: string | null;
	status: string | null;
	deliveredAt: string | null;
	estimatedDeliveryAt: string | null;
	trackingInfo: ShopifyTrackingInfoNode[] | null;
}

interface ShopifyMoneySet {
	shopMoney: { amount: string; currencyCode?: string };
}

interface ShopifyDiscountValue {
	__typename?: string;
	amount?: string;
	currencyCode?: string;
	percentage?: number;
}

interface ShopifyDiscountApplicationNode {
	code?: string | null;
	targetType?: string | null;
	value?: ShopifyDiscountValue | null;
}

interface ShopifyOrderNode {
	id: string;
	name: string;
	email: string | null;
	phone: string | null;
	displayFinancialStatus: string | null;
	displayFulfillmentStatus: string | null;
	createdAt: string;
	cancelledAt: string | null;
	totalPriceSet: ShopifyMoneySet | null;
	currentTotalPriceSet?: ShopifyMoneySet | null;
	totalRefundedSet: { shopMoney: { amount: string } } | null;
	discountCodes?: string[] | null;
	totalDiscountsSet?: ShopifyMoneySet | null;
	currentTotalDiscountsSet?: ShopifyMoneySet | null;
	discountApplications?: {
		edges?: {
			node?: ShopifyDiscountApplicationNode | null;
		}[] | null;
	} | null;
	refunds?: {
		createdAt: string | null;
		totalRefundedSet: { shopMoney: { amount: string } } | null;
		transactions?: {
			nodes: {
				kind: string | null;
				status: string | null;
				amountSet: { shopMoney: { amount: string } } | null;
			}[];
		} | null;
		refundLineItems?: {
			nodes: {
				quantity: number;
				restockType?: string | null;
				lineItem?: { id: string } | null;
			}[];
		} | null;
	}[] | null;
	tags: string[];
	risk?: { recommendation: string | null } | null;
	shippingAddress?: {
		address1?: string | null;
		address2?: string | null;
		city: string | null;
		provinceCode: string | null;
		zip?: string | null;
	} | null;
	shippingLine?: {
		title: string;
		originalPriceSet: ShopifyMoneySet | null;
		discountedPriceSet?: ShopifyMoneySet | null;
	} | null;
	lineItems: {
		edges: {
			node: {
				id?: string | null;
				title?: string | null;
				name: string;
				sku: string | null;
				quantity: number;
				currentQuantity?: number | null;
				refundableQuantity?: number | null;
				image?: { url: string } | null;
				originalUnitPriceSet: ShopifyMoneySet | null;
				discountedTotalSet?: ShopifyMoneySet | null;
				priceAfterAllDiscountsBeforeTaxesSet?: ShopifyMoneySet | null;
				taxLines?: { priceSet?: ShopifyMoneySet | null }[] | null;
				customAttributes?: { key: string; value: string }[] | null;
			};
		}[];
	};
	fulfillments?: ShopifyFulfillmentNode[] | null;
}

function mapShippingLine(
	line: ShopifyOrderNode["shippingLine"],
): ShopifyShippingLine | null {
	if (!line) return null;
	const original = line.originalPriceSet?.shopMoney.amount ?? null;
	const discounted = line.discountedPriceSet?.shopMoney.amount ?? null;
	return {
		title: line.title,
		price: discounted ?? original,
		originalPrice: original,
		discountedPrice: discounted,
		currencyCode:
			line.discountedPriceSet?.shopMoney.currencyCode ??
			line.originalPriceSet?.shopMoney.currencyCode ??
			null,
	};
}

function mapDiscountCodes(node: {
	discountCodes?: string[] | null;
	discountApplications?: {
		edges?: {
			node?: ShopifyDiscountApplicationNode | null;
		}[] | null;
	} | null;
}): ShopifyDiscountCode[] {
	const byCode = new Map<string, ShopifyDiscountCode>();

	for (const edge of node.discountApplications?.edges ?? []) {
		const code = edge.node?.code?.trim();
		if (!code) continue;
		const value = edge.node?.value;
		const amount =
			typeof value?.amount === "string" && value.amount !== ""
				? value.amount
				: null;
		const percentage =
			typeof value?.percentage === "number" && Number.isFinite(value.percentage)
				? value.percentage
				: null;
		byCode.set(code, {
			code,
			amount,
			percentage,
			targetType: edge.node?.targetType ?? null,
		});
	}

	for (const raw of node.discountCodes ?? []) {
		const code = raw.trim();
		if (!code || byCode.has(code)) continue;
		byCode.set(code, {
			code,
			amount: null,
			percentage: null,
			targetType: null,
		});
	}

	return [...byCode.values()];
}

function sumTaxAmounts(
	lines: { priceSet?: ShopifyMoneySet | null }[] | null | undefined,
): string | null {
	if (!lines || lines.length === 0) return null;
	let cents = 0;
	let saw = false;
	for (const line of lines) {
		const amount = Number(line.priceSet?.shopMoney.amount);
		if (!Number.isFinite(amount)) continue;
		saw = true;
		cents += Math.round(amount * 100);
	}
	return saw ? (cents / 100).toFixed(2) : null;
}

function pendingRefundAmount(
	refund: NonNullable<ShopifyOrderNode["refunds"]>[number],
): number {
	let cents = 0;
	for (const tx of refund.transactions?.nodes ?? []) {
		const kind = (tx.kind ?? "").toUpperCase();
		const status = (tx.status ?? "").toUpperCase();
		if (kind !== "REFUND") continue;
		if (status !== "PENDING" && status !== "AWAITING_RESPONSE") continue;
		const amount = Number(tx.amountSet?.shopMoney.amount);
		if (!Number.isFinite(amount) || amount <= 0) continue;
		cents += Math.round(amount * 100);
	}
	return cents / 100;
}

function refundedQuantityByLineId(node: ShopifyOrderNode): Map<string, number> {
	const totals = new Map<string, number>();
	for (const refund of node.refunds ?? []) {
		for (const line of refund.refundLineItems?.nodes ?? []) {
			if (line.restockType?.toUpperCase() === "CANCEL") continue;
			const id = line.lineItem?.id;
			if (!id || line.quantity <= 0) continue;
			totals.set(id, (totals.get(id) ?? 0) + line.quantity);
		}
	}
	return totals;
}

function mapOrderNode(node: ShopifyOrderNode): ShopifyOrder {
	const refundedByLineId = refundedQuantityByLineId(node);
	return {
		shopifyOrderId: node.id.split("/").pop()!,
		orderName: node.name,
		email: (node.email ?? "").toLowerCase(),
		phone: node.phone,
		financialStatus: node.displayFinancialStatus?.toLowerCase() ?? null,
		fulfillmentStatus: node.displayFulfillmentStatus?.toLowerCase() ?? null,
		displayFulfillmentStatus: node.displayFulfillmentStatus,
		currencyCode: node.totalPriceSet?.shopMoney.currencyCode ?? "USD",
		shippingAddress: node.shippingAddress
			? {
					address1: node.shippingAddress.address1 ?? null,
					address2: node.shippingAddress.address2 ?? null,
					city: node.shippingAddress.city,
					provinceCode: node.shippingAddress.provinceCode,
					zip: node.shippingAddress.zip ?? null,
				}
			: null,
		shippingLine: mapShippingLine(node.shippingLine),
		discountCodes: mapDiscountCodes(node),
		totalDiscounts: node.totalDiscountsSet?.shopMoney.amount ?? null,
		currentTotalDiscounts: node.currentTotalDiscountsSet?.shopMoney.amount ?? null,
		total: node.totalPriceSet?.shopMoney.amount ?? null,
		currentTotal: node.currentTotalPriceSet?.shopMoney.amount ?? null,
		refundedAmount: node.totalRefundedSet?.shopMoney.amount ?? null,
		refunds: (node.refunds ?? [])
			.filter((refund) => refund.createdAt)
			.map((refund) => ({
				createdAt: new Date(refund.createdAt as string),
				amount: Number(refund.totalRefundedSet?.shopMoney.amount ?? 0) || 0,
				pendingAmount: pendingRefundAmount(refund),
			})),
		tags: node.tags,
		lineItems: node.lineItems.edges.map((e) => ({
			id: e.node.id ?? null,
			title: e.node.title ?? null,
			name: e.node.name,
			sku: e.node.sku,
			quantity: e.node.quantity,
			currentQuantity:
				typeof e.node.currentQuantity === "number"
					? e.node.currentQuantity
					: e.node.quantity,
			refundedQuantity: e.node.id
				? (refundedByLineId.get(e.node.id) ?? 0)
				: 0,
			refundableQuantity:
				typeof e.node.refundableQuantity === "number"
					? e.node.refundableQuantity
					: e.node.quantity,
			price: e.node.originalUnitPriceSet?.shopMoney.amount ?? null,
			discountedTotal: e.node.discountedTotalSet?.shopMoney.amount ?? null,
			amountAfterDiscounts:
				e.node.priceAfterAllDiscountsBeforeTaxesSet?.shopMoney.amount ?? null,
			taxAmount: sumTaxAmounts(e.node.taxLines),
			imageUrl: e.node.image?.url ?? null,
			currencyCode:
				e.node.originalUnitPriceSet?.shopMoney.currencyCode ??
				e.node.discountedTotalSet?.shopMoney.currencyCode ??
				null,
			customAttributes: e.node.customAttributes ?? [],
		})),
		shopifyCreatedAt: new Date(node.createdAt),
		cancelledAt: node.cancelledAt ? new Date(node.cancelledAt) : null,
		riskRecommendation: node.risk?.recommendation?.toLowerCase() ?? null,
		fulfillments: (node.fulfillments ?? [])
			.filter((fulfillment) => {
				const status = fulfillment.status?.toLowerCase() ?? "";
				return status !== "cancelled" && status !== "canceled";
			})
			.map((fulfillment) => ({
				displayStatus: fulfillment.displayStatus?.toLowerCase() ?? null,
				status: fulfillment.status?.toLowerCase() ?? null,
				deliveredAt: fulfillment.deliveredAt
					? new Date(fulfillment.deliveredAt)
					: null,
				estimatedDeliveryAt: fulfillment.estimatedDeliveryAt
					? new Date(fulfillment.estimatedDeliveryAt)
					: null,
				tracking: (fulfillment.trackingInfo ?? []).map((info) => ({
					company: info.company,
					number: info.number,
					url: info.url,
				})),
			})),
	};
}

function rememberOrderSummary(order: ShopifyOrder) {
	orderSummaryCache.set(order.shopifyOrderId, {
		total: orderDisplayTotal(order.currentTotal, order.total),
		itemCount: order.lineItems.reduce(
			(sum, item) => sum + (item.quantity ?? 0),
			0,
		),
	});
}

function chunkIds(ids: string[], size: number) {
	const chunks: string[][] = [];
	for (let i = 0; i < ids.length; i += size) {
		chunks.push(ids.slice(i, i + size));
	}
	return chunks;
}

function escapeSearchValue(value: string): string {
	return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function toOrderGid(shopifyOrderId: string): string {
	return shopifyOrderId.startsWith("gid://")
		? shopifyOrderId
		: `gid://shopify/Order/${shopifyOrderId}`;
}

/**
 * Live lookup of Shopify orders whose customer email matches `email`.
 * Includes cancelled/archived (`status:any`) so support can still match
 * against historical orders.
 */
export async function findOrdersByEmail(
	email: string,
	options: { first?: number; detail?: "full" | "history" } = {},
): Promise<ShopifyOrder[]> {
	const trimmed = email.trim().toLowerCase();
	if (!trimmed) return [];
	if (!(await isShopifyConnected())) return [];

	const first = options.first ?? 25;
	const detail = options.detail ?? "full";
	return ordersByEmailCache.get(`${detail}:${first}:${trimmed}`, async () => {
		const data = await shopifyGraphQL<{
			orders: { edges: { node: ShopifyOrderNode }[] };
		}>(detail === "history" ? ORDERS_BY_QUERY_HISTORY : ORDERS_BY_QUERY, {
			first,
			query: `email:"${escapeSearchValue(trimmed)}" status:any`,
		});

		return (data.orders?.edges ?? []).map((e) => {
			const order = mapOrderNode(e.node);
			rememberOrderSummary(order);
			return order;
		});
	});
}

/**
 * Shopify order ids whose customer-facing name is exactly this number
 * (`#1042` or `1042`). Cancelled and archived orders are included.
 */
export async function findOrderIdsByNumber(
	orderNumber: string,
): Promise<string[]> {
	const normalized = orderNumber.trim().replace(/^#/, "").replace(/\s+/g, "");
	if (!/^\d+$/.test(normalized)) return [];
	if (!(await isShopifyConnected())) return [];

	const escaped = escapeSearchValue(normalized);
	const data = await shopifyGraphQL<{
		orders: { edges: { node: { id: string; name: string } }[] } | null;
	}>(ORDER_IDS_BY_NAME, {
		query: `(name:"#${escaped}" OR name:"${escaped}") status:any`,
	});

	const ids = new Set<string>();
	for (const edge of data.orders?.edges ?? []) {
		const name = edge.node.name.replace(/^#/, "").trim();
		if (name !== normalized) continue;
		const id = edge.node.id.split("/").pop();
		if (id) ids.add(id);
	}
	return [...ids];
}

/** True when a recent getOrderById result is still inside the short-lived cache. */
export function hasFreshOrder(shopifyOrderId: string): boolean {
	const trimmed = shopifyOrderId.trim();
	if (!trimmed) return false;
	return orderByIdCache.peek(trimmed) !== undefined;
}

/** Drop a cached order so the next open refetches it from Shopify. */
export function invalidateCachedOrder(shopifyOrderId: string | null | undefined) {
	const trimmed = shopifyOrderId?.trim();
	if (!trimmed) return;
	orderByIdCache.drop(trimmed);
	orderSummaryCache.drop(trimmed);
}

export async function getOrderById(
	shopifyOrderId: string,
	options?: { bust?: boolean },
): Promise<ShopifyOrder | null> {
	const trimmed = shopifyOrderId.trim();
	if (!trimmed) return null;
	if (!(await isShopifyConnected())) return null;

	return orderByIdCache.get(
		trimmed,
		async () => {
			const data = await shopifyGraphQL<{ order: ShopifyOrderNode | null }>(
				ORDER_BY_ID,
				{ id: toOrderGid(trimmed) },
			);
			const order = data.order ? mapOrderNode(data.order) : null;
			if (order) rememberOrderSummary(order);
			return order;
		},
		{ bust: options?.bust },
	);
}

/**
 * Lightweight totals for queue rows. One `nodes` round trip per 50 ids
 * instead of a full order (+ line items, images, fulfillments) per ticket.
 */
export async function getOrderSummariesByIds(
	shopifyOrderIds: string[],
): Promise<Map<string, OrderListSummary>> {
	if (!(await isShopifyConnected())) return new Map();

	const unique = [
		...new Set(
			shopifyOrderIds
				.map((id) => id.trim())
				.filter((id): id is string => Boolean(id)),
		),
	];
	const summaries = new Map<string, OrderListSummary>();
	const missing: string[] = [];

	for (const id of unique) {
		const hit = orderSummaryCache.peek(id);
		if (hit !== undefined) {
			if (hit) summaries.set(id, hit);
			continue;
		}
		missing.push(id);
	}

	await Promise.all(
		chunkIds(missing, 50).map(async (chunk) => {
			const data = await shopifyGraphQL<{
				nodes: Array<{
					id?: string;
					totalPriceSet?: { shopMoney: { amount: string } } | null;
					currentTotalPriceSet?: { shopMoney: { amount: string } } | null;
					currentSubtotalLineItemsQuantity?: number | null;
				} | null>;
			}>(ORDER_SUMMARIES_BY_IDS, {
				ids: chunk.map(toOrderGid),
			});

			const found = new Set<string>();
			for (const node of data.nodes ?? []) {
				if (!node?.id) continue;
				const id = node.id.split("/").pop();
				if (!id) continue;
				const summary: OrderListSummary = {
					total: orderDisplayTotal(
						node.currentTotalPriceSet?.shopMoney.amount,
						node.totalPriceSet?.shopMoney.amount,
					),
					itemCount: node.currentSubtotalLineItemsQuantity ?? 0,
				};
				found.add(id);
				orderSummaryCache.set(id, summary);
				summaries.set(id, summary);
			}
			for (const id of chunk) {
				if (!found.has(id)) orderSummaryCache.set(id, null);
			}
		}),
	);

	return summaries;
}
