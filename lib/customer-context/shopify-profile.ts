import { findCustomerByEmail } from "@/lib/shopify/customers";
import { findOrdersByEmail, type ShopifyOrder } from "@/lib/shopify/orders";
import type { CustomerContextShopifySnapshot } from "./snapshot";

/** Live Shopify customer and order history for one email address. */
export async function loadShopifySnapshot(
	email: string,
): Promise<CustomerContextShopifySnapshot> {
	const [customerResult, ordersResult] = await Promise.all([
		findCustomerByEmail(email).then(
			(customer) => ({ customer, failed: false }),
			(error) => {
				console.error("[customer-context] Shopify customer lookup failed:", error);
				return { customer: null, failed: true };
			},
		),
		findOrdersByEmail(email, { first: 50, detail: "history" }).then(
			(orders) => ({ orders, failed: false }),
			(error) => {
				console.error("[customer-context] Shopify order lookup failed:", error);
				return { orders: [] as ShopifyOrder[], failed: true };
			},
		),
	]);

	const customer = customerResult.customer;
	const orders = ordersResult.orders;
	if (
		!customer &&
		orders.length === 0 &&
		(customerResult.failed || ordersResult.failed)
	) {
		throw new Error("Shopify lookup failed");
	}

	let refunded = 0;
	let spendFromOrders = 0;
	let firstOrderAt: Date | null = null;
	for (const order of orders) {
		refunded += moneyAmount(order.refundedAmount);
		if (!order.cancelledAt) spendFromOrders += moneyAmount(order.total);
		if (!firstOrderAt || order.shopifyCreatedAt < firstOrderAt) {
			firstOrderAt = order.shopifyCreatedAt;
		}
	}

	const officialSpend = customer?.amountSpent;
	const lifetimeSpend =
		officialSpend != null && officialSpend > 0
			? officialSpend
			: spendFromOrders > 0
				? roundToCents(spendFromOrders)
				: (officialSpend ?? 0);
	const orderCount = customer?.numberOfOrders ?? orders.length;
	const refundRate =
		lifetimeSpend > 0
			? Math.min(1, refunded / lifetimeSpend)
			: refunded > 0
				? 1
				: null;
	const found = Boolean(customer) || orders.length > 0;

	return {
		found: found && !(customerResult.failed && ordersResult.failed),
		orderCount,
		lifetimeSpend: roundToCents(lifetimeSpend),
		currencyCode: customer?.currencyCode ?? null,
		refundRate: refundRate == null ? null : Math.round(refundRate * 1000) / 1000,
		rfmGroup: customer?.rfmGroup ?? null,
		predictedSpend: customer?.predictedSpendTier ?? null,
		subscriberStatus: customer?.productSubscriberStatus ?? null,
		customerSince: (customer?.createdAt ?? firstOrderAt)?.toISOString() ?? null,
	};
}

function moneyAmount(value: string | null | undefined): number {
	const amount = Number(value ?? 0);
	return Number.isFinite(amount) ? amount : 0;
}

function roundToCents(amount: number): number {
	return Math.round(amount * 100) / 100;
}
