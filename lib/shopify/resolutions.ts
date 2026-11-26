import { shopifyGraphQL } from "./client";
import {
	clampUnitQuantity,
	refundableUnitCount,
	type ItemQuantitySelection,
} from "./line-quantity";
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
            currentQuantity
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
        maximumRefundableSet { shopMoney { amount currencyCode } }
        shipping {
          amountSet { shopMoney { amount currencyCode } }
        }
        suggestedTransactions {
          gateway
          kind
          amountSet { shopMoney { amount currencyCode } }
          maximumRefundableSet { shopMoney { amount currencyCode } }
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

const PREFERRED_REPLACEMENT_SHIPPING_TITLE = "Standard";

const DRAFT_ORDER_CREATE = `#graphql
  mutation CreateReplacementDraft($input: DraftOrderInput!) {
    draftOrderCreate(input: $input) {
      draftOrder { id }
      userErrors { field message }
    }
  }
`;

const DRAFT_ORDER_CALCULATE = `#graphql
  mutation CalculateReplacementDraft($input: DraftOrderInput!) {
    draftOrderCalculate(input: $input) {
      calculatedDraftOrder {
        availableShippingRates {
          handle
          title
          price { amount currencyCode }
        }
      }
      userErrors { field message }
    }
  }
`;

const DRAFT_ORDER_UPDATE = `#graphql
  mutation UpdateReplacementDraft($id: ID!, $input: DraftOrderInput!) {
    draftOrderUpdate(id: $id, input: $input) {
      draftOrder {
        id
        shippingLine {
          discountedPriceSet { shopMoney { amount } }
        }
      }
      userErrors { field message }
    }
  }
`;

const DRAFT_ORDER_COMPLETE = `#graphql
  mutation CompleteReplacementDraft($id: ID!) {
    draftOrderComplete(id: $id) {
      draftOrder {
        id
        order {
          id
          name
          statusPageUrl
        }
      }
      userErrors { field message }
    }
  }
`;

const DRAFT_ORDER_READY = `#graphql
  query ReplacementDraftReady($id: ID!) {
    draftOrder(id: $id) {
      ready
    }
  }
`;

const DRAFT_ORDER_DELETE = `#graphql
  mutation DeleteReplacementDraft($input: DraftOrderDeleteInput!) {
    draftOrderDelete(input: $input) {
      deletedId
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

type ShippingRateOption = {
	handle: string;
	title: string;
	price: { amount: string; currencyCode: string };
};

type DraftMailingAddress = NonNullable<ReturnType<typeof mailingAddressInput>>;

type DraftLineItem =
	| { variantId: string; quantity: number }
	| {
			title: string;
			quantity: number;
			sku: string | null;
			originalUnitPriceWithCurrency: { amount: string; currencyCode: string };
			requiresShipping: boolean;
			taxable: boolean;
	  };

type DraftOrderInputPayload = {
	email?: string;
	phone?: string;
	note: string;
	tags: string[];
	acceptAutomaticDiscounts: boolean;
	presentmentCurrencyCode: string;
	appliedDiscount: {
		title: string;
		description: string;
		value: number;
		valueType: "PERCENTAGE";
	};
	customAttributes: Array<{ key: string; value: string }>;
	metafields: Array<{
		namespace: string;
		key: string;
		type: string;
		value: string;
	}>;
	lineItems: DraftLineItem[];
	shippingAddress: DraftMailingAddress;
	billingAddress: DraftMailingAddress;
	purchasingEntity?: { customerId: string };
};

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
				currentQuantity?: number | null;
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

export function visibleResolutionItems(
	order: ResolutionOrder,
): ResolutionLineItem[] {
	return namedLineItems(order);
}

function refundableUnits(node: {
	quantity: number;
	currentQuantity?: number | null;
	refundableQuantity?: number | null;
}): number {
	return refundableUnitCount(node);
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
			refundableQuantity: refundableUnits(edge.node),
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
	/** Units to refund for each selected line. Omitted entries use the remaining refundable quantity. */
	itemQuantities?: ItemQuantitySelection[] | null;
	amount: number;
	includeShipping: boolean;
	includeDiscount?: boolean;
	note: string;
	idempotencyKey: string;
}): Promise<IssuedRefund> {
	const chosen = selectedQuantities(
		input.order,
		input.itemIndexes,
		input.itemQuantities,
		"refund",
	);
	if (chosen.some(({ item }) => !item.id)) {
		throw new Error(
			"This order is missing line item IDs, so a refund can't be issued.",
		);
	}
	const refundLineItems = chosen.map(({ item, quantity }) => ({
		lineItemId: item.id,
		quantity,
		restockType: "NO_RESTOCK",
	}));

	const moneyOnly = refundLineItems.length === 0;
	if (moneyOnly && input.itemIndexes.length > 0) {
		throw new Error("None of the selected items can still be refunded.");
	}

	const suggested = await suggestedRefund({
		orderGid: input.order.gid,
		refundLineItems,
		refundShipping: input.includeShipping,
	});

	const suggestedTotal = parseAmount(suggested.amountSet?.shopMoney.amount);
	// Partial refunds skip the bundle discount, so they can exceed Shopify's
	// discounted suggestion. Cap at the payment still left on the order.
	const paymentCap = parseAmount(
		suggested.maximumRefundableSet?.shopMoney.amount,
	);
	const ceiling =
		paymentCap != null && paymentCap > 0 ? paymentCap : suggestedTotal;
	const requested = Math.max(0, Math.round(input.amount * 100) / 100);
	const targetAmount =
		moneyOnly || ceiling == null ? requested : clampAmount(requested, ceiling);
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
		suggestedTotal == null || Math.abs(suggestedTotal - targetAmount) > 0.009;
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
			refund.totalRefundedSet?.shopMoney.currencyCode ??
			input.order.currencyCode,
	};
}

export async function createReplacementOrder(input: {
	order: ResolutionOrder;
	itemIndexes: number[];
	/** Units to replace for each selected line. Omitted entries use the ordered quantity. */
	itemQuantities?: ItemQuantitySelection[] | null;
	note: string;
}): Promise<IssuedReplacement> {
	const chosen = selectedQuantities(
		input.order,
		input.itemIndexes,
		input.itemQuantities,
		"replace",
	);
	if (chosen.length === 0) {
		throw new Error("Select at least one item to replace.");
	}

	const address = mailingAddressInput(input.order.shippingAddress);
	if (!address) {
		throw new Error(
			"This order has no shipping address, so a replacement can't be created.",
		);
	}

	const lineItems = chosen.map(({ item, quantity }) => {
		if (item.variantId) {
			return { variantId: item.variantId, quantity };
		}
		return {
			title: item.title?.trim() || item.name.trim() || "Replacement item",
			quantity,
			sku: item.sku,
			originalUnitPriceWithCurrency: {
				amount: moneyString(parseAmount(item.price) ?? 0),
				currencyCode: input.order.currencyCode,
			},
			requiresShipping: true,
			taxable: false,
		};
	});

	const email = input.order.email?.trim() || undefined;
	const phone = input.order.shippingAddress?.phone?.trim() || undefined;
	const draftInput: DraftOrderInputPayload = {
		...(email ? { email } : {}),
		...(phone ? { phone } : {}),
		note: input.note,
		tags: ["replacement"],
		acceptAutomaticDiscounts: false,
		presentmentCurrencyCode: input.order.currencyCode,
		appliedDiscount: {
			title: "REPLACEMENT",
			description: "Complimentary replacement",
			value: 100,
			valueType: "PERCENTAGE",
		},
		customAttributes: [{ key: "replacement_for", value: input.order.name }],
		metafields: [
			{
				namespace: "puffin",
				key: "replacement_for",
				type: "single_line_text_field",
				value: input.order.name,
			},
		],
		lineItems,
		shippingAddress: address,
		billingAddress: address,
		...(input.order.customerId
			? { purchasingEntity: { customerId: input.order.customerId } }
			: {}),
	};

	let draftId: string | null = null;
	try {
		draftId = await createReplacementDraft(draftInput);
		// Taxes and shipping keep calculating after create and after the
		// shipping update. Completing during that window fails with
		// "This order has not finished calculating".
		const deadline = Date.now() + 15_000;
		await waitForReplacementDraftReady(draftId, deadline - 8_000);
		const rates = await calculateReplacementShippingRates(draftInput, deadline);
		await updateReplacementDraftShipping(
			draftId,
			freeReplacementShippingLine(rates, input.order.currencyCode),
			deadline,
		);
		await waitForReplacementDraftReady(draftId, deadline - 4_000);
		return await completeReplacementDraft(draftId, deadline);
	} catch (error) {
		if (draftId) {
			await deleteReplacementDraftQuietly(draftId);
		}
		throw error;
	}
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

async function createReplacementDraft(
	input: DraftOrderInputPayload,
): Promise<string> {
	const data = await shopifyGraphQL<{
		draftOrderCreate: {
			draftOrder: { id: string } | null;
			userErrors: UserError[];
		};
	}>(DRAFT_ORDER_CREATE, { input });
	throwIfUserErrors(
		data.draftOrderCreate.userErrors,
		"Couldn't issue this replacement",
	);
	const id = data.draftOrderCreate.draftOrder?.id;
	if (!id) {
		throw new Error("Shopify did not return a replacement draft.");
	}
	return id;
}

async function calculateReplacementShippingRates(
	input: DraftOrderInputPayload,
	deadline: number,
): Promise<ShippingRateOption[]> {
	let delay = 400;
	while (true) {
		try {
			const withDiscount = await requestAvailableShippingRates(input, true);
			if (withDiscount.length > 0) return withDiscount;
			return await requestAvailableShippingRates(input, false);
		} catch (error) {
			if (!isStillCalculatingError(error) || Date.now() >= deadline)
				throw error;
			await sleep(Math.min(delay, Math.max(50, deadline - Date.now())));
			delay = Math.min(Math.round(delay * 1.5), 1500);
		}
	}
}

async function requestAvailableShippingRates(
	input: DraftOrderInputPayload,
	includeDiscount: boolean,
): Promise<ShippingRateOption[]> {
	const data = await shopifyGraphQL<{
		draftOrderCalculate: {
			calculatedDraftOrder: {
				availableShippingRates: ShippingRateOption[];
			} | null;
			userErrors: UserError[];
		};
	}>(DRAFT_ORDER_CALCULATE, {
		input: {
			lineItems: input.lineItems,
			shippingAddress: input.shippingAddress,
			billingAddress: input.billingAddress,
			presentmentCurrencyCode: input.presentmentCurrencyCode,
			acceptAutomaticDiscounts: false,
			...(includeDiscount ? { appliedDiscount: input.appliedDiscount } : {}),
			...(input.email ? { email: input.email } : {}),
			...(input.phone ? { phone: input.phone } : {}),
			...(input.purchasingEntity
				? { purchasingEntity: input.purchasingEntity }
				: {}),
		},
	});
	throwIfUserErrors(
		data.draftOrderCalculate.userErrors,
		"Couldn't calculate shipping for this replacement",
	);
	return (
		data.draftOrderCalculate.calculatedDraftOrder?.availableShippingRates ?? []
	);
}

function freeReplacementShippingLine(
	rates: ShippingRateOption[],
	currencyCode: string,
): {
	title: string;
	priceWithCurrency: { amount: string; currencyCode: string };
} {
	const chosen =
		rates.find(
			(rate) => rate.title.trim() === PREFERRED_REPLACEMENT_SHIPPING_TITLE,
		) ?? rates[0];
	// A shippingRateHandle bills the configured rate and ignores a $0 price.
	// Complimentary replacements use a custom line at $0 with the same title.
	return {
		title: chosen?.title.trim() || PREFERRED_REPLACEMENT_SHIPPING_TITLE,
		priceWithCurrency: { amount: "0.00", currencyCode },
	};
}

async function updateReplacementDraftShipping(
	draftId: string,
	shippingLine: {
		title: string;
		priceWithCurrency: { amount: string; currencyCode: string };
	},
	deadline: number,
): Promise<void> {
	let delay = 400;
	while (true) {
		const data = await shopifyGraphQL<{
			draftOrderUpdate: {
				draftOrder: {
					id: string;
					shippingLine: {
						discountedPriceSet: { shopMoney: { amount: string } } | null;
					} | null;
				} | null;
				userErrors: UserError[];
			};
		}>(DRAFT_ORDER_UPDATE, {
			id: draftId,
			input: { shippingLine },
		});
		if (
			isStillCalculating(data.draftOrderUpdate.userErrors) &&
			Date.now() < deadline
		) {
			await sleep(Math.min(delay, Math.max(50, deadline - Date.now())));
			delay = Math.min(Math.round(delay * 1.5), 1500);
			continue;
		}
		throwIfUserErrors(
			data.draftOrderUpdate.userErrors,
			"Couldn't set shipping on this replacement",
		);
		const draft = data.draftOrderUpdate.draftOrder;
		const charged =
			parseAmount(draft?.shippingLine?.discountedPriceSet?.shopMoney.amount) ??
			null;
		if (!draft || charged == null || charged > 0) {
			throw new Error(
				"Couldn't set free shipping on this replacement, so it was not completed.",
			);
		}
		return;
	}
}

async function waitForReplacementDraftReady(
	draftId: string,
	deadline: number,
): Promise<void> {
	let delay = 300;
	while (Date.now() + 200 < deadline) {
		const data = await shopifyGraphQL<{
			draftOrder: { ready: boolean } | null;
		}>(DRAFT_ORDER_READY, { id: draftId });
		if (!data.draftOrder) {
			throw new Error("Shopify could not load the replacement draft.");
		}
		if (data.draftOrder.ready) return;
		await sleep(Math.min(delay, Math.max(50, deadline - Date.now())));
		delay = Math.min(Math.round(delay * 1.5), 1200);
	}
}

async function completeReplacementDraft(
	draftId: string,
	deadline: number,
): Promise<IssuedReplacement> {
	// Completing a draft reserves inventory (unlike orderCreate's
	// DECREMENT_IGNORING_POLICY). Do not pass sourceName — it would
	// re-attribute the order away from the Draft Orders channel.
	let delay = 400;
	while (true) {
		const data = await shopifyGraphQL<{
			draftOrderComplete: {
				draftOrder: {
					id: string;
					order: {
						id: string;
						name: string;
						statusPageUrl: string | null;
					} | null;
				} | null;
				userErrors: UserError[];
			};
		}>(DRAFT_ORDER_COMPLETE, { id: draftId });
		if (
			isStillCalculating(data.draftOrderComplete.userErrors) &&
			Date.now() < deadline
		) {
			await sleep(Math.min(delay, Math.max(50, deadline - Date.now())));
			delay = Math.min(Math.round(delay * 1.5), 1500);
			continue;
		}
		if (isStillCalculating(data.draftOrderComplete.userErrors)) {
			throw new Error(
				"Shopify is still calculating this replacement. Wait a moment and try again.",
			);
		}
		throwIfUserErrors(
			data.draftOrderComplete.userErrors,
			"Couldn't complete this replacement",
		);
		const order = data.draftOrderComplete.draftOrder?.order;
		if (!order) {
			throw new Error("Shopify did not return a replacement order.");
		}
		return {
			orderId: order.id,
			orderName: order.name,
			statusPageUrl: order.statusPageUrl,
		};
	}
}

async function deleteReplacementDraftQuietly(draftId: string): Promise<void> {
	try {
		await shopifyGraphQL<{
			draftOrderDelete: {
				deletedId: string | null;
				userErrors: UserError[];
			};
		}>(DRAFT_ORDER_DELETE, { input: { id: draftId } });
	} catch (error) {
		console.error(
			"[createReplacementOrder] leftover draft could not be deleted:",
			draftId,
			error,
		);
	}
}

function selectedQuantities(
	order: ResolutionOrder,
	itemIndexes: number[],
	itemQuantities: ItemQuantitySelection[] | null | undefined,
	mode: "refund" | "replace",
): Array<{ item: ResolutionLineItem; quantity: number }> {
	const visible = namedLineItems(order);
	const explicit = itemQuantities
		? new Map(itemQuantities.map((entry) => [entry.index, entry.quantity]))
		: null;
	return [...new Set(itemIndexes)]
		.sort((a, b) => a - b)
		.flatMap((index) => {
			const item = visible[index];
			if (!item) return [];
			const max =
				mode === "refund"
					? item.refundableQuantity
					: Math.max(0, item.quantity);
			const requested = explicit?.has(index) ? explicit.get(index)! : max;
			const quantity = clampUnitQuantity(requested, max);
			if (quantity <= 0) return [];
			return [{ item, quantity }];
		});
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
					maximumRefundableSet: MoneySet | null;
					shipping: { amountSet: MoneySet | null } | null;
					suggestedTransactions: Array<{
						gateway: string | null;
						kind: string | null;
						amountSet: MoneySet | null;
						maximumRefundableSet: MoneySet | null;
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
			maximumRefundableSet: null,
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
			maximumRefundableSet: null,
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

function transactionRefundCap(txn: {
	amountSet: MoneySet | null;
	maximumRefundableSet?: MoneySet | null;
}): number {
	return (
		parseAmount(txn.maximumRefundableSet?.shopMoney.amount) ??
		parseAmount(txn.amountSet?.shopMoney.amount) ??
		0
	);
}

function allocateTransactions(
	suggested: Array<{
		gateway: string | null;
		kind: string | null;
		amountSet: MoneySet | null;
		maximumRefundableSet?: MoneySet | null;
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
		const capCents = Math.round(transactionRefundCap(txn) * 100);
		const cents = Math.min(remainingCents, Math.max(0, capCents));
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
		const capCents = Math.round(transactionRefundCap(txn) * 100);
		const cents = Math.min(remainingCents, Math.max(0, capCents));
		if (cents > 0) {
			allocated.push({
				orderId: orderGid,
				parentId: txn.parentTransaction!.id,
				kind: "REFUND",
				gateway: txn.gateway!,
				amount: moneyString(cents / 100),
			});
			remainingCents -= cents;
		}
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

function throwIfUserErrors(
	errors: UserError[] | null | undefined,
	fallback: string,
) {
	if (!errors?.length) return;
	throw new Error(errors.map((error) => error.message).join("; ") || fallback);
}

function isStillCalculating(errors: UserError[] | null | undefined): boolean {
	return Boolean(
		errors?.some((error) =>
			error.message.toLowerCase().includes("has not finished calculating"),
		),
	);
}

function isStillCalculatingError(error: unknown): boolean {
	return (
		error instanceof Error &&
		error.message.toLowerCase().includes("has not finished calculating")
	);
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
