import type { ShopifyOrder } from "@/lib/shopify/orders";
import { orderDisplayTotal } from "@/lib/shopify/order-display-total";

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
	/** Units still ordered, excluding refunded and removed units. */
	currentQuantity: number;
	/** Units refunded without being canceled off the order. */
	refundedQuantity: number;
	title: string | null;
	name: string;
	image: { url: string } | null;
	originalUnitPriceSet: MoneySet | null;
	discountedTotalSet: MoneySet | null;
	/** Merchandise left on the line after every discount, including codes. Excludes tax. */
	amountAfterDiscounts: string | null;
	/** Tax charged on the line, including tax on units that were already refunded. */
	taxAmount: string | null;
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
	currentTotalDiscountsSet: MoneySet | null;
	totalPriceSet: MoneySet | null;
	currentTotalPriceSet: MoneySet | null;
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
					currentQuantity: item.currentQuantity,
					refundedQuantity: item.refundedQuantity,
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
					amountAfterDiscounts: item.amountAfterDiscounts,
					taxAmount: item.taxAmount,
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
		currentTotalDiscountsSet: moneySet(order.currentTotalDiscounts, order.currencyCode),
		totalPriceSet: moneySet(order.total, order.currencyCode),
		currentTotalPriceSet: moneySet(order.currentTotal, order.currencyCode),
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

/**
 * Lines to show on Their Order. Shopify leaves a removed item on the order
 * and keeps `quantity` at the original count; `currentQuantity` drops to 0.
 * Refunded units stay on the card.
 */
export function orderCardLineItems(order: Order): OrderLineItem[] {
	return indexedOrderLineItems(order).map(({ item }) => item);
}

/** Named lines still on the order, with indexes that match the stored refund selection. */
export function indexedOrderLineItems(
	order: Order,
): Array<{ item: OrderLineItem; index: number }> {
	return order.lineItems.edges
		.map((edge) => edge.node)
		.filter((item) => Boolean(item.name?.trim() || item.title?.trim()))
		.flatMap((node, index) => {
			const item = presentLineItem(node);
			return item ? [{ item, index }] : [];
		});
}

/** Units that can still be refunded, excluding lines removed from the order. */
export function indexedRefundLineItems(
	order: Order,
): Array<{ item: OrderLineItem; index: number }> {
	return indexedOrderLineItems(order).flatMap(({ item, index }) => {
		const refundable = Math.min(
			typeof item.refundableQuantity === "number"
				? item.refundableQuantity
				: item.quantity,
			item.quantity,
		);
		if (refundable <= 0) return [];
		if (refundable === item.quantity) {
			return [{ item: { ...item, refundableQuantity: refundable }, index }];
		}
		const share = refundable / item.quantity;
		return [
			{
				index,
				item: {
					...item,
					quantity: refundable,
					refundableQuantity: refundable,
					discountedTotalSet: scaleMoneySet(item.discountedTotalSet, share),
					amountAfterDiscounts: scaleAmount(item.amountAfterDiscounts, share),
					taxAmount: scaleAmount(item.taxAmount, share),
				},
			},
		];
	});
}

function presentLineItem(item: OrderLineItem): OrderLineItem | null {
	const original = item.quantity;
	if (original <= 0) return null;
	const current =
		typeof item.currentQuantity === "number" ? item.currentQuantity : original;
	const refunded = Math.max(0, item.refundedQuantity ?? 0);
	const visible = Math.min(original, Math.max(0, current) + refunded);
	if (visible <= 0) return null;
	if (visible === original) return item;
	const share = visible / original;
	return {
		...item,
		quantity: visible,
		discountedTotalSet: scaleMoneySet(item.discountedTotalSet, share),
		amountAfterDiscounts: scaleAmount(item.amountAfterDiscounts, share),
		taxAmount: scaleAmount(item.taxAmount, share),
	};
}

function scaleMoneySet(set: MoneySet | null, share: number): MoneySet | null {
	if (!set) return null;
	const amount = parseMoneyAmount(set.shopMoney.amount);
	if (amount == null) return set;
	return {
		shopMoney: {
			amount: (Math.round(amount * share * 100) / 100).toFixed(2),
			currencyCode: set.shopMoney.currencyCode,
		},
	};
}

function scaleAmount(value: string | null, share: number): string | null {
	const amount = parseMoneyAmount(value);
	if (amount == null) return value;
	return (Math.round(amount * share * 100) / 100).toFixed(2);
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

function roundMoney(value: number): number {
	return Math.round(value * 100) / 100;
}

/**
 * What the customer paid for the units that can still be refunded.
 * `discountedTotalSet` leaves out order-level and code discounts, so a refund
 * built from it returns the pre-discount price.
 */
export function lineItemRefundAmount(
	order: Order | null,
	item: OrderLineItem,
	allItems: OrderLineItem[],
): number {
	const qty = item.quantity > 0 ? item.quantity : 1;
	const refundable =
		typeof item.refundableQuantity === "number" && item.refundableQuantity >= 0
			? item.refundableQuantity
			: qty;
	const remainingShare = Math.min(1, refundable / qty);
	const catalog = lineItemTotal(item);
	const after = parseMoneyAmount(item.amountAfterDiscounts);
	const merchandise =
		after != null
			? after
			: catalog != null
				? roundMoney(catalog * remainingShare)
				: 0;
	const tax = roundMoney((parseMoneyAmount(item.taxAmount) ?? 0) * remainingShare);
	const extra = order ? unexplainedDiscountShare(order, item, allItems) : 0;
	return Math.max(0, roundMoney(merchandise + tax - extra));
}

function unexplainedDiscountShare(
	order: Order,
	item: OrderLineItem,
	allItems: OrderLineItem[],
): number {
	const orderDiscount =
		parseMoneyAmount(order.currentTotalDiscountsSet?.shopMoney.amount) ??
		orderDiscountAmount(order) ??
		0;
	if (orderDiscount <= 0 || allItems.length === 0) return 0;

	let embeddedCents = 0;
	let weightCents = 0;
	let itemWeightCents = 0;
	for (const candidate of allItems) {
		const catalog = lineItemTotal(candidate) ?? 0;
		const after = parseMoneyAmount(candidate.amountAfterDiscounts);
		const known =
			after != null
				? Math.max(0, catalog - after)
				: lineItemDiscountAmount(candidate);
		embeddedCents += Math.round(known * 100);
		const weight = Math.round((lineItemOriginalTotal(candidate) ?? catalog) * 100);
		weightCents += weight;
		if (candidate === item) itemWeightCents = weight;
	}

	const shippingDiscount = Math.max(
		0,
		(originalShippingAmount(order) ?? 0) - (shippingAmount(order) ?? 0),
	);
	const unexplainedCents = Math.max(
		0,
		Math.round(orderDiscount * 100) -
			embeddedCents -
			Math.round(shippingDiscount * 100),
	);
	if (unexplainedCents <= 0 || weightCents <= 0 || itemWeightCents <= 0) return 0;
	return roundMoney((unexplainedCents * itemWeightCents) / weightCents / 100);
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

/** Order total after edits and removals. Falls back to the original total. */
export function orderCardTotal(order: Order): number | null {
	return orderDisplayTotal(
		order.currentTotalPriceSet?.shopMoney.amount,
		order.totalPriceSet?.shopMoney.amount,
	);
}

/** Discount still applied after edits and removals. */
export function orderCardDiscountAmount(order: Order): number | null {
	const current = parseMoneyAmount(order.currentTotalDiscountsSet?.shopMoney.amount);
	if (current != null) return current > 0 ? current : null;
	return orderDiscountAmount(order);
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
