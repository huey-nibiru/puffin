import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ordersCache, type NewOrderCache } from "@/db/schema";
import { shopifyGraphQL } from "./client";

const PAGE_SIZE = 50;

const ORDERS_QUERY = `#graphql
  query SyncOrders($first: Int!, $after: String, $query: String) {
    orders(first: $first, after: $after, query: $query, sortKey: UPDATED_AT) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          name
          email
          phone
          displayFinancialStatus
          displayFulfillmentStatus
          createdAt
          cancelledAt
          currencyCode
          subtotalPriceSet { shopMoney { amount } }
          totalShippingPriceSet { shopMoney { amount } }
          totalTaxSet { shopMoney { amount } }
          totalPriceSet { shopMoney { amount } }
          totalRefundedSet { shopMoney { amount } }
          totalOutstandingSet { shopMoney { amount } }
          totalDiscountsSet { shopMoney { amount } }
          discountCodes
          shippingLine { title }
          note
          tags
          risk {
            assessments {
              riskLevel
            }
          }
          lineItems(first: 100) {
            edges {
              node {
                name
                sku
                quantity
                fulfillmentStatus
                originalUnitPriceSet { shopMoney { amount } }
              }
            }
          }
          fulfillments(first: 10) {
            createdAt
          }
          billingAddress {
            address1
            address2
            city
            provinceCode
            zip
            country
          }
          shippingAddress {
            address1
            address2
            city
            provinceCode
            zip
            country
          }
        }
      }
    }
  }
`;

interface ShopifyOrderNode {
	id: string;
	name: string;
	email: string | null;
	phone: string | null;
	displayFinancialStatus: string | null;
	displayFulfillmentStatus: string | null;
	createdAt: string;
	cancelledAt: string | null;
	currencyCode: string;
	subtotalPriceSet: { shopMoney: { amount: string } } | null;
	totalShippingPriceSet: { shopMoney: { amount: string } } | null;
	totalTaxSet: { shopMoney: { amount: string } } | null;
	totalPriceSet: { shopMoney: { amount: string } } | null;
	totalRefundedSet: { shopMoney: { amount: string } } | null;
	totalOutstandingSet: { shopMoney: { amount: string } } | null;
	totalDiscountsSet: { shopMoney: { amount: string } } | null;
	discountCodes: string[];
	shippingLine: { title: string } | null;
	note: string | null;
	tags: string[];
	risk: { assessments: { riskLevel: string }[] };
	lineItems: {
		edges: {
			node: {
				name: string;
				sku: string | null;
				quantity: number;
				fulfillmentStatus: string;
				originalUnitPriceSet: { shopMoney: { amount: string } } | null;
			};
		}[];
	};
	fulfillments: { createdAt: string }[];
	billingAddress: Record<string, unknown> | null;
	shippingAddress: Record<string, unknown> | null;
}

interface OrdersQueryResult {
	orders: {
		pageInfo: { hasNextPage: boolean; endCursor: string | null };
		edges: { node: ShopifyOrderNode }[];
	};
}

// Highest-severity-first, since riskAssessments can return multiple
// assessments (Shopify's own + any risk apps installed).
const RISK_SEVERITY = ["HIGH", "MEDIUM", "LOW", "PENDING", "NONE"];

function mapOrderNode(node: ShopifyOrderNode): NewOrderCache {
	// gid://shopify/Order/5723904393286 -> "5723904393286"
	const shopifyOrderId = node.id.split("/").pop()!;

	const worstRisk = node.risk.assessments
		.map((r) => r.riskLevel)
		.sort((a, b) => RISK_SEVERITY.indexOf(a) - RISK_SEVERITY.indexOf(b))[0];

	const latestFulfillmentAt = node.fulfillments
		.map((f) => f.createdAt)
		.sort()
		.at(-1);

	return {
		shopifyOrderId,
		orderName: node.name,
		email: (node.email ?? "").toLowerCase(),
		phone: node.phone,

		// displayFinancialStatus/displayFulfillmentStatus come back SCREAMING_CASE
		// (e.g. "PARTIALLY_REFUNDED"); your enum values are lowercase snake_case.
		financialStatus: node.displayFinancialStatus?.toLowerCase() as any,
		fulfillmentStatus: node.displayFulfillmentStatus?.toLowerCase() as any,

		currency: node.currencyCode,
		subtotal: node.subtotalPriceSet?.shopMoney.amount ?? null,
		shipping: node.totalShippingPriceSet?.shopMoney.amount ?? null,
		taxes: node.totalTaxSet?.shopMoney.amount ?? null,
		total: node.totalPriceSet?.shopMoney.amount ?? null,
		refundedAmount: node.totalRefundedSet?.shopMoney.amount ?? null,
		outstandingBalance: node.totalOutstandingSet?.shopMoney.amount ?? null,

		discountCode: node.discountCodes[0] ?? null,
		discountAmount: node.totalDiscountsSet?.shopMoney.amount ?? null,

		shippingMethod: node.shippingLine?.title ?? null,

		lineItems: node.lineItems.edges.map((e) => ({
			name: e.node.name,
			sku: e.node.sku,
			quantity: e.node.quantity,
			price: e.node.originalUnitPriceSet?.shopMoney.amount ?? null,
			fulfillmentStatus: e.node.fulfillmentStatus,
		})),

		billingAddress: node.billingAddress,
		shippingAddress: node.shippingAddress,

		tags: node.tags.join(", "),
		riskLevel: worstRisk ?? null,
		note: node.note,

		shopifyCreatedAt: new Date(node.createdAt),
		// Shopify's GraphQL Order doesn't expose a single "paid at" timestamp —
		// pulling that precisely means querying the order's transactions and
		// taking the successful sale/capture's processedAt. Left null here;
		// wire that up if/when you actually need it for a workflow (e.g.
		// refund-window calculations). financialStatus is populated either way.
		paidAt: null,
		fulfilledAt: latestFulfillmentAt ? new Date(latestFulfillmentAt) : null,
		cancelledAt: node.cancelledAt ? new Date(node.cancelledAt) : null,

		syncedAt: new Date(),
	};
}

/**
 * Upserts a batch of orders into orders_cache, keyed on shopify_order_id.
 * On conflict, every column is refreshed from the incoming row (`excluded`)
 * except id/createdAt, which stay put.
 */
async function upsertOrders(rows: NewOrderCache[]) {
	if (rows.length === 0) return;

	await db
		.insert(ordersCache)
		.values(rows)
		.onConflictDoUpdate({
			target: ordersCache.shopifyOrderId,
			set: {
				orderName: sql`excluded.order_name`,
				email: sql`excluded.email`,
				phone: sql`excluded.phone`,
				financialStatus: sql`excluded.financial_status`,
				fulfillmentStatus: sql`excluded.fulfillment_status`,
				currency: sql`excluded.currency`,
				subtotal: sql`excluded.subtotal`,
				shipping: sql`excluded.shipping`,
				taxes: sql`excluded.taxes`,
				total: sql`excluded.total`,
				refundedAmount: sql`excluded.refunded_amount`,
				outstandingBalance: sql`excluded.outstanding_balance`,
				discountCode: sql`excluded.discount_code`,
				discountAmount: sql`excluded.discount_amount`,
				shippingMethod: sql`excluded.shipping_method`,
				lineItems: sql`excluded.line_items`,
				billingAddress: sql`excluded.billing_address`,
				shippingAddress: sql`excluded.shipping_address`,
				tags: sql`excluded.tags`,
				riskLevel: sql`excluded.risk_level`,
				note: sql`excluded.note`,
				shopifyCreatedAt: sql`excluded.shopify_created_at`,
				paidAt: sql`excluded.paid_at`,
				fulfilledAt: sql`excluded.fulfilled_at`,
				cancelledAt: sql`excluded.cancelled_at`,
				syncedAt: sql`excluded.synced_at`,
				updatedAt: new Date(),
			},
		});
}

export interface SyncOrdersResult {
	pagesFetched: number;
	ordersUpserted: number;
}

/**
 * Syncs orders from Shopify into orders_cache.
 *
 * - `mode: "full"` — pulls everything the `orders` query will return (last
 *   60 days unless your app has the `read_all_orders` scope). Use for the
 *   initial backfill.
 * - `mode: "incremental"` — pulls only orders updated since `updatedSince`.
 *   This is what your recurring sync cron should call.
 */
export async function syncOrders(
	options: { mode: "full" } | { mode: "incremental"; updatedSince: Date },
): Promise<SyncOrdersResult> {
	const searchQuery =
		options.mode === "incremental"
			? `updated_at:>='${options.updatedSince.toISOString()}' status:any`
			: `status:any`;

	let after: string | null = null;
	let hasNextPage = true;
	let pagesFetched = 0;
	let ordersUpserted = 0;

	while (hasNextPage) {
		const data: OrdersQueryResult = await shopifyGraphQL<OrdersQueryResult>(
			ORDERS_QUERY,
			{ first: PAGE_SIZE, after, query: searchQuery },
		);

		if (!data?.orders?.edges) {
			throw new Error(
				`Unexpected orders response shape — expected data.orders.edges. Got: ${JSON.stringify(data)}`,
			);
		}

		const rows = data.orders.edges.map((e) => mapOrderNode(e.node));
		await upsertOrders(rows);

		ordersUpserted += rows.length;
		pagesFetched += 1;
		hasNextPage = data.orders.pageInfo.hasNextPage;
		after = data.orders.pageInfo.endCursor;
	}

	return { pagesFetched, ordersUpserted };
}
