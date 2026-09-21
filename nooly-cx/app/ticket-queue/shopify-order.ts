import type { ShopifyOrder } from "@/lib/shopify/orders";

export interface MoneySet {
	shopMoney: {
		amount: string;
		currencyCode?: string;
	};
}

export interface OrderLineItem {
	id: string | null;
	quantity: number;
	refundableQuantity: number;
	title: string | null;
	name: string;
	image: { url: string } | null;
	originalUnitPriceSet: MoneySet | null;
	discountedTotalSet: MoneySet | null;
	customAttributes: Array<{ key: string; value: string }>;
}

export interface OrderFulfillment {
	deliveredAt: string | null;
	displayStatus: string | null;
	trackingInfo: Array<{
		number: string | null;
		company: string | null;
		url: string | null;
	}>;
}

export interface OrderDiscountCode {
	code: string;
	amount: string | null;
	percentage: number | null;
	targetType: string | null;
}

/**
 * Shopify Order fields used by the Their Order card. Shaped like the
 * Admin API response so the UI can read `order.name`, `order.shippingLine`, etc.
 */
export interface Order {
	id: string;
	name: string;
	shippingAddress: {
		address1: string | null;
		address2: string | null;
		city: string | null;
		provinceCode: string | null;
		zip: string | null;
	} | null;
	displayFulfillmentStatus: string | null;
	lineItems: {
		edges: Array<{ node: OrderLineItem }>;
	};
	shippingLine: {
		title: string;
		originalPriceSet: MoneySet | null;
		discountedPriceSet: MoneySet | null;
	} | null;
	discountCodes: OrderDiscountCode[];
	totalDiscountsSet: MoneySet | null;
	totalPriceSet: MoneySet | null;
	fulfillments: OrderFulfillment[];
	currencyCode: string;
	cancelledAt: string | null;
	financialStatus: string | null;
	refundedAmount: string | null;
	refunds: Array<{ createdAt: string; amount: number }>;
	tags: string[];
}

function moneySet(
	amount: string | null | undefined,
	currencyCode: string | null,
): MoneySet | null {
	if (amount == null || amount === "") return null;
	return {
		shopMoney: {
			amount,
			currencyCode: currencyCode ?? undefined,
		},
	};
}

export function toOrder(order: ShopifyOrder): Order {
	return {
		id: order.shopifyOrderId,
		name: order.orderName,
		shippingAddress: order.shippingAddress,
		displayFulfillmentStatus: order.displayFulfillmentStatus,
		lineItems: {
			edges: order.lineItems.map((item) => ({
				node: {
					id: item.id,
					quantity: item.quantity,
					refundableQuantity: item.refundableQuantity,
					title: item.title,
					name: item.name,
					image: item.imageUrl ? { url: item.imageUrl } : null,
					originalUnitPriceSet: item.price
						? {
								shopMoney: {
									amount: item.price,
									currencyCode: item.currencyCode ?? undefined,
								},
							}
						: null,
					discountedTotalSet: item.discountedTotal
						? {
								shopMoney: {
									amount: item.discountedTotal,
									currencyCode: item.currencyCode ?? undefined,
								},
							}
						: null,
					customAttributes: item.customAttributes,
				},
			})),
		},
		shippingLine: order.shippingLine
			? {
					title: order.shippingLine.title,
					originalPriceSet: moneySet(
						order.shippingLine.originalPrice ?? order.shippingLine.price,
						order.shippingLine.currencyCode,
					),
					discountedPriceSet: moneySet(
						order.shippingLine.discountedPrice ?? order.shippingLine.price,
						order.shippingLine.currencyCode,
					),
				}
			: null,
		discountCodes: order.discountCodes ?? [],
		totalDiscountsSet: moneySet(order.totalDiscounts, order.currencyCode),
		totalPriceSet: moneySet(order.total, order.currencyCode),
		fulfillments: order.fulfillments.map((fulfillment) => ({
			deliveredAt: fulfillment.deliveredAt
				? fulfillment.deliveredAt.toISOString()
				: null,
			displayStatus: fulfillment.displayStatus,
			trackingInfo: fulfillment.tracking.map((info) => ({
				number: info.number,
				company: info.company,
				url: info.url,
			})),
		})),
		currencyCode: order.currencyCode,
		cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
		financialStatus: order.financialStatus,
		refundedAmount: order.refundedAmount,
		refunds: order.refunds.map((refund) => ({
			createdAt: refund.createdAt.toISOString(),
			amount: refund.amount,
		})),
		tags: order.tags,
	};
}

export function shopifyAdminOrderUrl(shopifyOrderId: string): string | null {
	const domain = process.env.SHOPIFY_SHOP_DOMAIN?.trim();
	if (!domain) return null;
	const id = shopifyOrderId.replace(/^gid:\/\/shopify\/Order\//, "");
	return `https://${domain}/admin/orders/${id}`;
}

const DAMAGE_KEYS = new Set([
	"damaged",
	"damage",
	"damaged_in_transit",
	"damaged-in-transit",
	"issue",
	"_damaged",
]);

function isTruthyFlag(value: string): boolean {
	const normalized = value.trim().toLowerCase();
	return (
		normalized === "true" ||
		normalized === "yes" ||
		normalized === "1" ||
		normalized === "damaged"
	);
}

/** True when a line item property / custom attribute flags damage. */
export function isDamagedLineItem(item: OrderLineItem): boolean {
	return item.customAttributes.some((attr) => {
		const key = attr.key.trim().toLowerCase().replace(/\s+/g, "_");
		const value = attr.value.trim().toLowerCase();
		if (DAMAGE_KEYS.has(key) && (isTruthyFlag(attr.value) || value.includes("damaged"))) {
			return true;
		}
		return value.includes("damaged in transit") || value === "damaged in transit";
	});
}

export function formatShippingDestination(
	address: Order["shippingAddress"],
): string | null {
	if (!address) return null;
	const city = address.city?.trim();
	const province = address.provinceCode?.trim();
	if (city && province) return `${city}, ${province}`;
	return city || province || null;
}

export function parseMoneyAmount(value: string | null | undefined): number | null {
	if (value == null || value === "") return null;
	const amount = Number(value);
	return Number.isFinite(amount) ? amount : null;
}

export function lineItemUnitPrice(item: OrderLineItem): number | null {
	return parseMoneyAmount(item.originalUnitPriceSet?.shopMoney.amount);
}

export function lineItemTotal(item: OrderLineItem): number | null {
	const discounted = parseMoneyAmount(item.discountedTotalSet?.shopMoney.amount);
	if (discounted != null) return discounted;
	const unit = lineItemUnitPrice(item);
	if (unit == null) return null;
	return Math.round(unit * item.quantity * 100) / 100;
}

export function lineItemOriginalTotal(item: OrderLineItem): number | null {
	const unit = lineItemUnitPrice(item);
	if (unit == null) return null;
	return Math.round(unit * item.quantity * 100) / 100;
}

/** Discount allocated to a line item (original minus what the customer paid). */
export function lineItemDiscountAmount(item: OrderLineItem): number {
	const original = lineItemOriginalTotal(item);
	const discounted = lineItemTotal(item);
	if (original == null || discounted == null) return 0;
	return Math.max(0, Math.round((original - discounted) * 100) / 100);
}

export function shippingAmount(order: Order): number | null {
	return parseMoneyAmount(
		order.shippingLine?.discountedPriceSet?.shopMoney.amount ??
			order.shippingLine?.originalPriceSet?.shopMoney.amount,
	);
}

export function originalShippingAmount(order: Order): number | null {
	return parseMoneyAmount(order.shippingLine?.originalPriceSet?.shopMoney.amount);
}

export function orderDiscountAmount(order: Order): number | null {
	const amount = parseMoneyAmount(order.totalDiscountsSet?.shopMoney.amount);
	if (amount == null || amount <= 0) return null;
	return amount;
}

export function orderDiscountCodes(order: Order): string[] {
	return (order.discountCodes ?? [])
		.map((code) => code.code.trim())
		.filter(Boolean);
}

export function orderDiscountLabel(order: Order): string | null {
	const codes = orderDiscountCodes(order);
	if (codes.length === 0) {
		return orderDiscountAmount(order) != null ? "Discount" : null;
	}
	return codes.join(", ");
}

export function fulfillmentBadgeClass(status: string | null): string {
	switch ((status ?? "").toUpperCase()) {
		case "FULFILLED":
			return "border-emerald-200 bg-emerald-50 text-emerald-700";
		case "PARTIAL":
			return "border-amber-200 bg-amber-50 text-amber-800";
		case "IN_PROGRESS":
			return "border-sky-200 bg-sky-50 text-sky-700";
		case "ON_HOLD":
			return "border-amber-200 bg-amber-50 text-amber-800";
		case "UNFULFILLED":
		default:
			return "border-zinc-200 bg-zinc-100 text-zinc-600";
	}
}

export function primaryFulfillment(order: Order): OrderFulfillment | null {
	const withTracking = order.fulfillments.find((fulfillment) =>
		fulfillment.trackingInfo.some((info) => info.number || info.company),
	);
	return withTracking ?? order.fulfillments[0] ?? null;
}

export function primaryTracking(fulfillment: OrderFulfillment | null): {
	number: string | null;
	company: string | null;
	url: string | null;
} | null {
	if (!fulfillment) return null;
	return (
		fulfillment.trackingInfo.find((info) => info.number || info.company) ??
		fulfillment.trackingInfo[0] ??
		null
	);
}
