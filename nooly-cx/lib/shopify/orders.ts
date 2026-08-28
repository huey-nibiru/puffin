import { shopifyGraphQL } from "./client";

const ORDER_FIELDS = `#graphql
  id
  name
  email
  phone
  displayFinancialStatus
  displayFulfillmentStatus
  createdAt
  totalPriceSet { shopMoney { amount } }
  totalRefundedSet { shopMoney { amount } }
  tags
  lineItems(first: 100) {
    edges {
      node {
        name
        sku
        quantity
        originalUnitPriceSet { shopMoney { amount } }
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

const ORDER_BY_ID = `#graphql
  query OrderById($id: ID!) {
    order(id: $id) {
      ${ORDER_FIELDS}
    }
  }
`;

export type ShopifyLineItem = {
	name: string;
	sku: string | null;
	quantity: number;
	price: string | null;
};

export type ShopifyOrder = {
	shopifyOrderId: string;
	orderName: string;
	email: string;
	phone: string | null;
	financialStatus: string | null;
	fulfillmentStatus: string | null;
	total: string | null;
	refundedAmount: string | null;
	tags: string[];
	lineItems: ShopifyLineItem[];
	shopifyCreatedAt: Date;
};

interface ShopifyOrderNode {
	id: string;
	name: string;
	email: string | null;
	phone: string | null;
	displayFinancialStatus: string | null;
	displayFulfillmentStatus: string | null;
	createdAt: string;
	totalPriceSet: { shopMoney: { amount: string } } | null;
	totalRefundedSet: { shopMoney: { amount: string } } | null;
	tags: string[];
	lineItems: {
		edges: {
			node: {
				name: string;
				sku: string | null;
				quantity: number;
				originalUnitPriceSet: { shopMoney: { amount: string } } | null;
			};
		}[];
	};
}

function mapOrderNode(node: ShopifyOrderNode): ShopifyOrder {
	return {
		shopifyOrderId: node.id.split("/").pop()!,
		orderName: node.name,
		email: (node.email ?? "").toLowerCase(),
		phone: node.phone,
		financialStatus: node.displayFinancialStatus?.toLowerCase() ?? null,
		fulfillmentStatus: node.displayFulfillmentStatus?.toLowerCase() ?? null,
		total: node.totalPriceSet?.shopMoney.amount ?? null,
		refundedAmount: node.totalRefundedSet?.shopMoney.amount ?? null,
		tags: node.tags,
		lineItems: node.lineItems.edges.map((e) => ({
			name: e.node.name,
			sku: e.node.sku,
			quantity: e.node.quantity,
			price: e.node.originalUnitPriceSet?.shopMoney.amount ?? null,
		})),
		shopifyCreatedAt: new Date(node.createdAt),
	};
}

function escapeSearchValue(value: string): string {
	return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function toOrderGid(shopifyOrderId: string): string {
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
	options: { first?: number } = {},
): Promise<ShopifyOrder[]> {
	const trimmed = email.trim().toLowerCase();
	if (!trimmed) return [];

	const first = options.first ?? 25;
	const data = await shopifyGraphQL<{
		orders: { edges: { node: ShopifyOrderNode }[] };
	}>(ORDERS_BY_QUERY, {
		first,
		query: `email:"${escapeSearchValue(trimmed)}" status:any`,
	});

	return (data.orders?.edges ?? []).map((e) => mapOrderNode(e.node));
}

export async function getOrderById(
	shopifyOrderId: string,
): Promise<ShopifyOrder | null> {
	const trimmed = shopifyOrderId.trim();
	if (!trimmed) return null;

	const data = await shopifyGraphQL<{ order: ShopifyOrderNode | null }>(
		ORDER_BY_ID,
		{ id: toOrderGid(trimmed) },
	);

	return data.order ? mapOrderNode(data.order) : null;
}
