import { shopifyGraphQL } from "./client";
import { toOrderGid } from "./orders";

const RESOLUTION_ORDER = `#graphql
  query OrderForResolution($id: ID!) {
    order(id: $id) {
      id
      name
      email
      cancelledAt
      presentmentCurrencyCode
      customer { id }
      shippingAddress {
        firstName
        lastName
        address1
        address2
        city
        provinceCode
        zip
        countryCodeV2
        phone
        company
      }
      shippingLine {
        title
        code
        source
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
            refundableQuantity
            variant { id }
            originalUnitPriceSet { shopMoney { amount currencyCode } }
            discountedTotalSet { shopMoney { amount currencyCode } }
          }
        }
      }
    }
  }
`;

const SUGGESTED_REFUND = `#graphql
  query SuggestedRefund(
    $id: ID!
    $refundLineItems: [RefundLineItemInput!]
    $refundShipping: Boolean
  ) {
    order(id: $id) {
      suggestedRefund(
        refundLineItems: $refundLineItems
        refundShipping: $refundShipping
      ) {
        amountSet { shopMoney { amount currencyCode } }
        shipping {
          amountSet { shopMoney { amount currencyCode } }
        }
        suggestedTransactions {
          gateway
          kind
          amountSet { shopMoney { amount currencyCode } }
          parentTransaction { id }
        }
      }
      transactions(first: 50) {
        id
        kind
        status
        gateway
        amountSet { shopMoney { amount currencyCode } }
        parentTransaction { id }
      }
    }
  }
`;

function refundCreateMutation(idempotencyKey: string) {
	return `#graphql
    mutation RefundCreate($input: RefundInput!) {
      refundCreate(input: $input) @idempotent(key: "${idempotencyKey}") {
        refund {
          id
          totalRefundedSet { shopMoney { amount currencyCode } }
        }
        userErrors { field message }
      }
    }
  `;
}

const STANDARD_SHIPPING_FROM_ORDERS = `#graphql
  query StandardShippingFromOrders {
    orders(first: 25, sortKey: CREATED_AT, reverse: true) {
      edges {
        node {
          shippingLine {
            title
            code
            source
          }
        }
      }
    }
  }
`;

const CREATE_REPLACEMENT = `#graphql
  mutation CreateReplacementOrder(
    $order: OrderCreateOrderInput!
    $options: OrderCreateOptionsInput
  ) {
    orderCreate(order: $order, options: $options) {
      order {
        id
        name
        statusPageUrl
      }
      userErrors { field message }
    }
  }
`;

const ORDER_CANCEL = `#graphql
  mutation OrderCancel(
    $orderId: ID!
    $notifyCustomer: Boolean
    $refundMethod: OrderCancelRefundMethodInput!
    $restock: Boolean!
    $reason: OrderCancelReason!
    $staffNote: String
  ) {
    orderCancel(
      orderId: $orderId
      notifyCustomer: $notifyCustomer
      refundMethod: $refundMethod
      restock: $restock
      reason: $reason
      staffNote: $staffNote
    ) {
      job {
        id
        done
      }
      orderCancelUserErrors {
        field
        message
        code
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const JOB_BY_ID = `#graphql
  query JobById($id: ID!) {
    job(id: $id) {
      id
      done
    }
  }
`;

export type ResolutionLineItem = {
	id: string;
	title: string | null;
	name: string;
	sku: string | null;
	quantity: number;
	refundableQuantity: number;
	variantId: string | null;
	price: string | null;
	discountedTotal: string | null;
	currencyCode: string | null;
};

export type ResolutionShippingAddress = {
	firstName: string | null;
	lastName: string | null;
	address1: string | null;
	address2: string | null;
	city: string | null;
	provinceCode: string | null;
	zip: string | null;
	countryCode: string | null;
	phone: string | null;
	company: string | null;
};

export type ResolutionShippingMethod = {
	title: string;
	code: string | null;
	source: string | null;
};

export type ResolutionOrder = {
	gid: string;
	name: string;
	email: string | null;
	cancelledAt: Date | null;
	currencyCode: string;
	customerId: string | null;
	shippingAddress: ResolutionShippingAddress | null;
	shippingAmount: number | null;
	shippingMethod: ResolutionShippingMethod | null;
	lineItems: ResolutionLineItem[];
};

export type IssuedRefund = {
	refundId: string;
	amount: string;
	currencyCode: string;
};

export type IssuedReplacement = {
	orderId: string;
	orderName: string;
	statusPageUrl: string | null;
};

export type CancelledOrder = {
	orderId: string;
	orderName: string;
	alreadyCancelled: boolean;
	jobId: string | null;
};

type MoneySet = { shopMoney: { amount: string; currencyCode?: string } };

type UserError = { field?: string[] | null; message: string };

type ResolutionOrderNode = {
	id: string;
	name: string;
	email: string | null;
	cancelledAt: string | null;
	presentmentCurrencyCode: string | null;
	customer: { id: string } | null;
	shippingAddress: {
		firstName?: string | null;
		lastName?: string | null;
		address1?: string | null;
		address2?: string | null;
		city?: string | null;
		provinceCode?: string | null;
		zip?: string | null;
		countryCodeV2?: string | null;
		phone?: string | null;
		company?: string | null;
	} | null;
	shippingLine: {
		title?: string | null;
		code?: string | null;
		source?: string | null;
		originalPriceSet: MoneySet | null;
		discountedPriceSet?: MoneySet | null;
	} | null;
	lineItems: {
		edges: {
			node: {
				id: string | null;
				title: string | null;
				name: string;
				sku: string | null;
				quantity: number;
				refundableQuantity?: number | null;
				variant: { id: string } | null;
				originalUnitPriceSet: MoneySet | null;
				discountedTotalSet?: MoneySet | null;
			};
		}[];
	};
};

function namedLineItems(order: ResolutionOrder): ResolutionLineItem[] {
	return order.lineItems.filter((item) =>
		Boolean(item.name?.trim() || item.title?.trim()),
	);
}

export function visibleResolutionItems(order: ResolutionOrder): ResolutionLineItem[] {
	return namedLineItems(order);
}

export async function getOrderForResolution(
	shopifyOrderId: string,
): Promise<ResolutionOrder | null> {
	const trimmed = shopifyOrderId.trim();
	if (!trimmed) return null;

	const data = await shopifyGraphQL<{ order: ResolutionOrderNode | null }>(
		RESOLUTION_ORDER,
		{ id: toOrderGid(trimmed) },
	);
	if (!data.order) return null;

	const node = data.order;
	return {
		gid: node.id,
		name: node.name,
		email: node.email,
		cancelledAt: node.cancelledAt ? new Date(node.cancelledAt) : null,
		currencyCode: node.presentmentCurrencyCode ?? "USD",
		customerId: node.customer?.id ?? null,
		shippingAddress: node.shippingAddress
			? {
					firstName: node.shippingAddress.firstName ?? null,
					lastName: node.shippingAddress.lastName ?? null,
					address1: node.shippingAddress.address1 ?? null,
					address2: node.shippingAddress.address2 ?? null,
					city: node.shippingAddress.city ?? null,
					provinceCode: node.shippingAddress.provinceCode ?? null,
					zip: node.shippingAddress.zip ?? null,
					countryCode: node.shippingAddress.countryCodeV2 ?? null,
					phone: node.shippingAddress.phone ?? null,
					company: node.shippingAddress.company ?? null,
				}
			: null,
		shippingAmount: parseAmount(
			node.shippingLine?.discountedPriceSet?.shopMoney.amount ??
				node.shippingLine?.originalPriceSet?.shopMoney.amount,
		),
		shippingMethod: mapShippingMethod(node.shippingLine),
		lineItems: node.lineItems.edges.map((edge) => ({
			id: edge.node.id ?? "",
			title: edge.node.title,
			name: edge.node.name,
			sku: edge.node.sku,
			quantity: edge.node.quantity,
			refundableQuantity:
				typeof edge.node.refundableQuantity === "number"
					? edge.node.refundableQuantity
					: edge.node.quantity,
			variantId: edge.node.variant?.id ?? null,
			price: edge.node.originalUnitPriceSet?.shopMoney.amount ?? null,
			discountedTotal: edge.node.discountedTotalSet?.shopMoney.amount ?? null,
			currencyCode:
				edge.node.originalUnitPriceSet?.shopMoney.currencyCode ??
				edge.node.discountedTotalSet?.shopMoney.currencyCode ??
				null,
		})),
	};
}

export async function refundSelectedItems(input: {
	order: ResolutionOrder;
	itemIndexes: number[];
	amount: number;
	includeShipping: boolean;
	includeDiscount?: boolean;
	note: string;
	idempotencyKey: string;
}): Promise<IssuedRefund> {
	const items =
		input.itemIndexes.length === 0
			? []
			: selectedItems(input.order, input.itemIndexes);
	if (items.some((item) => !item.id)) {
		throw new Error(
			"This order is missing line item IDs, so a refund can't be issued.",
		);
	}
	const refundLineItems = items
		.filter((item) => item.refundableQuantity > 0)
		.map((item) => ({
			lineItemId: item.id,
			quantity: item.refundableQuantity,
			restockType: "NO_RESTOCK",
		}));

	const moneyOnly = refundLineItems.length === 0;
	if (moneyOnly && items.length > 0) {
		throw new Error("None of the selected items can still be refunded.");
	}

	const suggested = await suggestedRefund({
		orderGid: input.order.gid,
		refundLineItems,
		refundShipping: input.includeShipping,
	});

	const suggestedTotal = parseAmount(suggested.amountSet?.shopMoney.amount);
	// Shopify's suggested refund already applies order discounts. When the
	// agent unselects the discount, refund original item prices (a discrepancy).
	// Money-only refunds (custom amount, no line items) also need the requested
	// dollar amount rather than Shopify's $0 suggested total.
	const targetAmount =
		moneyOnly || input.includeDiscount === false
			? Math.max(0, Math.round(input.amount * 100) / 100)
			: clampAmount(input.amount, suggestedTotal ?? input.amount);
	if (targetAmount <= 0) {
		throw new Error("Refund amount must be greater than $0.00.");
	}

	const shippingAmount = input.includeShipping
		? (parseAmount(suggested.shipping?.amountSet?.shopMoney.amount) ??
			input.order.shippingAmount)
		: null;
	const transactions = allocateTransactions(
		suggested.suggestedTransactions ?? [],
		input.order.gid,
		targetAmount,
	);
	const hasDiscrepancy =
		suggestedTotal == null ||
		Math.abs(suggestedTotal - targetAmount) > 0.009;
	if (hasDiscrepancy && transactions.length === 0) {
		throw new Error(
			"This order has no refundable payment to apply a custom amount to.",
		);
	}

	const data = await shopifyGraphQL<{
		refundCreate: {
			refund: {
				id: string;
				totalRefundedSet: MoneySet | null;
			} | null;
			userErrors: UserError[];
		};
	}>(refundCreateMutation(idempotencyKey(input.idempotencyKey)), {
		input: {
			orderId: input.order.gid,
			note: input.note,
			notify: false,
			...(refundLineItems.length > 0 ? { refundLineItems } : {}),
			...(shippingAmount != null && shippingAmount > 0
				? { shipping: { amount: moneyString(shippingAmount) } }
				: {}),
			transactions,
			...(hasDiscrepancy ? { discrepancyReason: "OTHER" } : {}),
		},
	});

	throwIfUserErrors(data.refundCreate.userErrors, "Couldn't issue this refund");
	const refund = data.refundCreate.refund;
	if (!refund) {
		throw new Error("Shopify did not return a refund.");
	}

	const issuedAmount = refundedAmountFromCreate(refund, targetAmount);

	return {
		refundId: refund.id,
		amount: moneyString(issuedAmount),
		currencyCode:
			refund.totalRefundedSet?.shopMoney.currencyCode ?? input.order.currencyCode,
	};
}

export async function createReplacementOrder(input: {
	order: ResolutionOrder;
	itemIndexes: number[];
	note: string;
}): Promise<IssuedReplacement> {
	const items = selectedItems(input.order, input.itemIndexes);
	if (items.length === 0) {
		throw new Error("Select at least one item to replace.");
	}

	const address = mailingAddressInput(input.order.shippingAddress);
	if (!address) {
		throw new Error(
			"This order has no shipping address, so a replacement can't be created.",
		);
	}

	const lineItems = items.map((item) => {
		const quantity = Math.max(1, item.quantity);
		const priceSet = {
			shopMoney: {
				amount: moneyString(parseAmount(item.price) ?? 0),
				currencyCode: input.order.currencyCode,
			},
		};
		if (item.variantId) {
			return {
				variantId: item.variantId,
				quantity,
				priceSet,
				requiresShipping: true,
				taxable: false,
			};
		}
		return {
			title: item.title?.trim() || item.name.trim() || "Replacement item",
			quantity,
			sku: item.sku,
			priceSet,
			requiresShipping: true,
			taxable: false,
		};
	});

	const customer = input.order.customerId
		? { toAssociate: { id: input.order.customerId } }
		: input.order.email
			? { toUpsert: { email: input.order.email } }
			: undefined;
	const shipping = await resolveStandardShipping(input.order.shippingMethod);

	const data = await shopifyGraphQL<{
		orderCreate: {
			order: {
				id: string;
				name: string;
				statusPageUrl: string | null;
			} | null;
			userErrors: UserError[];
		};
	}>(CREATE_REPLACEMENT, {
		order: {
			email: input.order.email,
			phone: input.order.shippingAddress?.phone,
			note: input.note,
			tags: ["replacement"],
			financialStatus: "PAID",
			currency: input.order.currencyCode,
			taxesIncluded: true,
			customAttributes: [
				{ key: "replacement_for", value: input.order.name },
			],
			// Complimentary: 100% off. Shopify rejects SALE transactions of $0.
			discountCode: {
				itemPercentageDiscountCode: {
					code: "REPLACEMENT",
					percentage: 100,
				},
			},
			lineItems,
			shippingLines: [
				{
					title: shipping.title,
					code: shipping.code,
					source: shipping.source,
					priceSet: {
						shopMoney: {
							amount: "0.00",
							currencyCode: input.order.currencyCode,
						},
					},
				},
			],
			shippingAddress: address,
			billingAddress: address,
			...(customer ? { customer } : {}),
		},
		options: {
			inventoryBehaviour: "DECREMENT_IGNORING_POLICY",
			sendReceipt: true,
			sendFulfillmentReceipt: false,
		},
	});

	throwIfUserErrors(
		data.orderCreate.userErrors,
		"Couldn't issue this replacement",
	);
	const created = data.orderCreate.order;
	if (!created) {
		throw new Error("Shopify did not return a replacement order.");
	}

	return {
		orderId: created.id,
		orderName: created.name,
		statusPageUrl: created.statusPageUrl,
	};
}

export async function cancelShopifyOrder(input: {
	order: ResolutionOrder;
	note: string;
}): Promise<CancelledOrder> {
	if (input.order.cancelledAt) {
		return {
			orderId: input.order.gid,
			orderName: input.order.name,
			alreadyCancelled: true,
			jobId: null,
		};
	}

	const staffNote = input.note.trim().slice(0, 255);
	const data = await shopifyGraphQL<{
		orderCancel: {
			job: { id: string; done: boolean } | null;
			orderCancelUserErrors: UserError[];
			userErrors: UserError[];
		};
	}>(ORDER_CANCEL, {
		orderId: input.order.gid,
		reason: "CUSTOMER",
		restock: true,
		notifyCustomer: false,
		staffNote: staffNote || null,
		refundMethod: { originalPaymentMethodsRefund: true },
	});

	throwIfUserErrors(
		[
			...(data.orderCancel.orderCancelUserErrors ?? []),
			...(data.orderCancel.userErrors ?? []),
		],
		"Couldn't cancel this order",
	);

	const job = data.orderCancel.job;
	const settled = await waitForCancelToSettle(input.order.gid, job);
	if (!settled?.cancelledAt) {
		throw new Error(
			"Shopify accepted the cancellation, but the order is still processing. Check the order in Shopify before retrying.",
		);
	}

	return {
		orderId: settled.gid,
		orderName: settled.name,
		alreadyCancelled: false,
		jobId: job?.id ?? null,
	};
}

async function waitForCancelToSettle(
	orderGid: string,
	startedJob: { id: string; done: boolean } | null,
): Promise<ResolutionOrder | null> {
	const deadline = Date.now() + 20_000;
	let delay = 400;
	let job = startedJob;

	while (Date.now() < deadline) {
		if (job && !job.done) {
			try {
				const data = await shopifyGraphQL<{
					job: { id: string; done: boolean } | null;
				}>(JOB_BY_ID, { id: job.id });
				if (data.job?.done) {
					job = data.job;
				}
			} catch (error) {
				console.error("[cancelShopifyOrder] job poll failed:", error);
			}
		}

		const order = await getOrderForResolution(orderGid);
		if (order?.cancelledAt) return order;

		await sleep(delay);
		delay = Math.min(Math.round(delay * 1.5), 2000);
	}

	return getOrderForResolution(orderGid);
}

function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

const STANDARD_SHIPPING: ResolutionShippingMethod = {
	title: "Standard",
	code: "Standard",
	source: "shopify",
};

let cachedStandardShipping: ResolutionShippingMethod | null = null;
let standardShippingInflight: Promise<ResolutionShippingMethod> | null = null;

function mapShippingMethod(
	line:
		| {
				title?: string | null;
				code?: string | null;
				source?: string | null;
		  }
		| null
		| undefined,
): ResolutionShippingMethod | null {
	const title = line?.title?.trim();
	if (!title) return null;
	return {
		title,
		code: line?.code?.trim() || null,
		source: line?.source?.trim() || null,
	};
}

function isShopifyStandardShipping(
	method: ResolutionShippingMethod | null,
): method is ResolutionShippingMethod {
	if (!method) return false;
	const label = `${method.code ?? ""} ${method.title}`.toLowerCase();
	if (!/\bstandard\b/.test(label)) return false;
	if (/\bpump\b|\btiktok\b|\bseller\b/.test(label)) return false;
	return (method.source ?? "shopify").toLowerCase() === "shopify";
}

async function resolveStandardShipping(
	fromOrder: ResolutionShippingMethod | null,
): Promise<ResolutionShippingMethod> {
	if (isShopifyStandardShipping(fromOrder)) {
		return {
			title: fromOrder.title,
			code: fromOrder.code ?? "Standard",
			source: fromOrder.source ?? "shopify",
		};
	}

	if (cachedStandardShipping) return cachedStandardShipping;
	if (!standardShippingInflight) {
		standardShippingInflight = lookupStandardShipping()
			.then((method) => {
				cachedStandardShipping = method;
				return method;
			})
			.finally(() => {
				standardShippingInflight = null;
			});
	}
	return standardShippingInflight;
}

async function lookupStandardShipping(): Promise<ResolutionShippingMethod> {
	try {
		const data = await shopifyGraphQL<{
			orders: {
				edges: Array<{
					node: {
						shippingLine: {
							title?: string | null;
							code?: string | null;
							source?: string | null;
						} | null;
					};
				}>;
			};
		}>(STANDARD_SHIPPING_FROM_ORDERS);

		for (const edge of data.orders.edges) {
			const method = mapShippingMethod(edge.node.shippingLine);
			if (isShopifyStandardShipping(method)) {
				return {
					title: method.title,
					code: method.code ?? "Standard",
					source: method.source ?? "shopify",
				};
			}
		}
	} catch (error) {
		console.error("[lookupStandardShipping] failed:", error);
	}
	return STANDARD_SHIPPING;
}

function selectedItems(
	order: ResolutionOrder,
	itemIndexes: number[],
): ResolutionLineItem[] {
	const visible = namedLineItems(order);
	const unique = [...new Set(itemIndexes)].sort((a, b) => a - b);
	const items = unique.flatMap((index) => {
		const item = visible[index];
		return item ? [item] : [];
	});
	if (items.length === 0) {
		throw new Error("Select at least one item.");
	}
	return items;
}

async function suggestedRefund(input: {
	orderGid: string;
	refundLineItems: Array<{
		lineItemId: string;
		quantity: number;
		restockType: string;
	}>;
	refundShipping: boolean;
}) {
	try {
		const data = await shopifyGraphQL<{
			order: {
				suggestedRefund: {
					amountSet: MoneySet | null;
					shipping: { amountSet: MoneySet | null } | null;
					suggestedTransactions: Array<{
						gateway: string | null;
						kind: string | null;
						amountSet: MoneySet | null;
						parentTransaction: { id: string } | null;
					}> | null;
				} | null;
				transactions: Array<{
					id: string;
					kind: string | null;
					status: string | null;
					gateway: string | null;
					amountSet: MoneySet | null;
					parentTransaction: { id: string } | null;
				}> | null;
			} | null;
		}>(SUGGESTED_REFUND, {
			id: input.orderGid,
			refundLineItems: input.refundLineItems,
			refundShipping: input.refundShipping,
		});

		const suggested = data.order?.suggestedRefund ?? {
			amountSet: null,
			shipping: null,
			suggestedTransactions: [],
		};
		const suggestedTransactions = suggested.suggestedTransactions ?? [];
		if (
			suggestedTransactions.some(
				(txn) => txn.parentTransaction?.id && txn.gateway,
			)
		) {
			return { ...suggested, suggestedTransactions };
		}

		return {
			...suggested,
			suggestedTransactions: refundableParentTransactions(
				data.order?.transactions ?? [],
			),
		};
	} catch (error) {
		console.error("[suggestedRefund] lookup failed:", error);
		return {
			amountSet: null,
			shipping: null,
			suggestedTransactions: [],
		};
	}
}

function refundableParentTransactions(
	transactions: Array<{
		id: string;
		kind: string | null;
		status: string | null;
		gateway: string | null;
		amountSet: MoneySet | null;
		parentTransaction: { id: string } | null;
	}>,
): Array<{
	gateway: string | null;
	kind: string | null;
	amountSet: MoneySet | null;
	parentTransaction: { id: string } | null;
}> {
	return transactions
		.filter(
			(txn) =>
				(txn.kind === "SALE" || txn.kind === "CAPTURE") &&
				txn.status === "SUCCESS" &&
				Boolean(txn.gateway) &&
				Boolean(txn.id),
		)
		.map((txn) => ({
			gateway: txn.gateway,
			kind: "REFUND",
			amountSet: txn.amountSet,
			parentTransaction: { id: txn.id },
		}));
}

function allocateTransactions(
	suggested: Array<{
		gateway: string | null;
		kind: string | null;
		amountSet: MoneySet | null;
		parentTransaction: { id: string } | null;
	}>,
	orderGid: string,
	targetAmount: number,
): Array<{
	orderId: string;
	parentId?: string;
	kind: string;
	gateway: string;
	amount: string;
}> {
	const usable = suggested.filter(
		(txn) => txn.parentTransaction?.id && txn.gateway,
	);
	if (usable.length === 0) return [];

	let remainingCents = Math.round(targetAmount * 100);
	const allocated: Array<{
		orderId: string;
		parentId?: string;
		kind: string;
		gateway: string;
		amount: string;
	}> = [];

	for (const txn of usable) {
		if (remainingCents <= 0) break;
		const suggestedCents = Math.round(
			(parseAmount(txn.amountSet?.shopMoney.amount) ?? 0) * 100,
		);
		const cents = Math.min(remainingCents, Math.max(0, suggestedCents));
		if (cents <= 0) continue;
		allocated.push({
			orderId: orderGid,
			parentId: txn.parentTransaction!.id,
			kind: "REFUND",
			gateway: txn.gateway!,
			amount: moneyString(cents / 100),
		});
		remainingCents -= cents;
	}

	if (allocated.length === 0 && usable.length > 0 && remainingCents > 0) {
		const txn = usable[0]!;
		allocated.push({
			orderId: orderGid,
			parentId: txn.parentTransaction!.id,
			kind: "REFUND",
			gateway: txn.gateway!,
			amount: moneyString(remainingCents / 100),
		});
		remainingCents = 0;
	}

	if (remainingCents > 0 && allocated.length > 0) {
		const last = allocated[allocated.length - 1]!;
		last.amount = moneyString(Number(last.amount) + remainingCents / 100);
	}

	return allocated;
}

function mailingAddressInput(address: ResolutionShippingAddress | null) {
	if (!address?.address1?.trim() || !address.countryCode) return null;
	return {
		firstName: address.firstName,
		lastName: address.lastName,
		address1: address.address1,
		address2: address.address2,
		city: address.city,
		provinceCode: address.provinceCode,
		zip: address.zip,
		countryCode: address.countryCode,
		phone: address.phone,
		company: address.company,
	};
}

function throwIfUserErrors(errors: UserError[] | null | undefined, fallback: string) {
	if (!errors?.length) return;
	throw new Error(errors.map((error) => error.message).join("; ") || fallback);
}

function idempotencyKey(value: string): string {
	if (!/^[0-9a-f-]{36}$/i.test(value)) {
		throw new Error("Invalid refund idempotency key");
	}
	return value.toLowerCase();
}

function refundedAmountFromCreate(
	refund: { totalRefundedSet: MoneySet | null },
	fallback: number,
): number {
	const fromTotal = parseAmount(refund.totalRefundedSet?.shopMoney.amount);
	if (fromTotal != null && fromTotal > 0) return fromTotal;
	return Math.max(0, Math.round(fallback * 100) / 100);
}

function parseAmount(value: string | null | undefined): number | null {
	if (value == null || value === "") return null;
	const amount = Number(value);
	return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : null;
}

function moneyString(value: number): string {
	return (Math.round(value * 100) / 100).toFixed(2);
}

function clampAmount(requested: number, maximum: number): number {
	const amount = Math.max(0, Math.round(requested * 100) / 100);
	const cap = Math.max(0, Math.round(maximum * 100) / 100);
	if (cap <= 0) return amount;
	return Math.min(amount, cap);
}
