/**
 * Phase 2: Extended Shopify actions
 * - Refund to store credit
 * - Reship order
 * - Change shipping address
 * - Modify order items (add/remove/swap/change quantities)
 * - Hold/release fulfillment
 * - Create draft order with payment link
 * - Tag order
 */

import { shopifyGraphQL } from "./client";
import {
	getOrderForResolution,
	type ResolutionOrder,
	type ResolutionShippingAddress,
} from "./resolutions";
import { toOrderGid } from "./orders";

type UserError = { field?: string[] | null; message: string };
type MoneySet = { shopMoney: { amount: string; currencyCode?: string } };

function throwIfUserErrors(
	errors: UserError[] | null | undefined,
	fallback: string,
) {
	if (!errors?.length) return;
	throw new Error(errors.map((error) => error.message).join("; ") || fallback);
}

/* -------------------------------------------------------------------------- */
/*  REFUND TO STORE CREDIT                                                    */
/* -------------------------------------------------------------------------- */

const GIFT_CARD_CREATE = `#graphql
  mutation CreateGiftCard($input: GiftCardCreateInput!) {
    giftCardCreate(input: $input) {
      giftCard {
        id
        code
        balance {
          amount
          currencyCode
        }
      }
      userErrors { field message }
    }
  }
`;

export async function refundToStoreCredit(input: {
	order: ResolutionOrder;
	amount: number;
	note: string;
}): Promise<{
	giftCardId: string;
	code: string;
	amount: string;
	currencyCode: string;
}> {
	if (input.amount <= 0) {
		throw new Error("Store credit amount must be greater than $0.00.");
	}

	const data = await shopifyGraphQL<{
		giftCardCreate: {
			giftCard: {
				id: string;
				code: string;
				balance: { amount: string; currencyCode: string };
			} | null;
			userErrors: UserError[];
		};
	}>(GIFT_CARD_CREATE, {
		input: {
			initialValue: input.amount.toFixed(2),
			customerId: input.order.customerId,
			note: input.note,
		},
	});

	throwIfUserErrors(
		data.giftCardCreate.userErrors,
		"Couldn't create store credit gift card",
	);

	const giftCard = data.giftCardCreate.giftCard;
	if (!giftCard) {
		throw new Error("Shopify did not return a gift card.");
	}

	return {
		giftCardId: giftCard.id,
		code: giftCard.code,
		amount: giftCard.balance.amount,
		currencyCode: giftCard.balance.currencyCode,
	};
}

/* -------------------------------------------------------------------------- */
/*  RESHIP ORDER                                                              */
/* -------------------------------------------------------------------------- */

export type ReshipResult = {
	orderId: string;
	orderName: string;
	statusPageUrl: string | null;
};

/**
 * Reship selected items from an order (creates a complimentary replacement).
 * This reuses the existing replacement order logic.
 */
export async function reshipOrder(input: {
	order: ResolutionOrder;
	itemIndexes: number[];
	note: string;
}): Promise<ReshipResult> {
	// Use the existing createReplacementOrder from resolutions
	const { createReplacementOrder } = await import("./resolutions");
	
	const result = await createReplacementOrder({
		order: input.order,
		itemIndexes: input.itemIndexes,
		note: input.note,
	});

	return {
		orderId: result.orderId,
		orderName: result.orderName,
		statusPageUrl: result.statusPageUrl,
	};
}

/* -------------------------------------------------------------------------- */
/*  CHANGE SHIPPING ADDRESS                                                   */
/* -------------------------------------------------------------------------- */

const ORDER_UPDATE = `#graphql
  mutation UpdateOrder($input: OrderInput!) {
    orderUpdate(input: $input) {
      order {
        id
        name
      }
      userErrors { field message }
    }
  }
`;

export async function changeShippingAddress(input: {
	orderId: string;
	newAddress: ResolutionShippingAddress;
}): Promise<{ orderId: string; orderName: string }> {
	if (!input.newAddress.address1?.trim() || !input.newAddress.countryCode) {
		throw new Error("Invalid shipping address: address1 and country are required.");
	}

	const data = await shopifyGraphQL<{
		orderUpdate: {
			order: { id: string; name: string } | null;
			userErrors: UserError[];
		};
	}>(ORDER_UPDATE, {
		input: {
			id: toOrderGid(input.orderId),
			shippingAddress: {
				firstName: input.newAddress.firstName,
				lastName: input.newAddress.lastName,
				address1: input.newAddress.address1,
				address2: input.newAddress.address2,
				city: input.newAddress.city,
				provinceCode: input.newAddress.provinceCode,
				zip: input.newAddress.zip,
				countryCode: input.newAddress.countryCode,
				phone: input.newAddress.phone,
				company: input.newAddress.company,
			},
		},
	});

	throwIfUserErrors(
		data.orderUpdate.userErrors,
		"Couldn't update shipping address",
	);

	const order = data.orderUpdate.order;
	if (!order) {
		throw new Error("Shopify did not return the updated order.");
	}

	return {
		orderId: order.id,
		orderName: order.name,
	};
}

/* -------------------------------------------------------------------------- */
/*  MODIFY ORDER ITEMS (Draft Order Edit)                                    */
/* -------------------------------------------------------------------------- */

const ORDER_EDIT_BEGIN = `#graphql
  mutation OrderEditBegin($id: ID!) {
    orderEditBegin(id: $id) {
      calculatedOrder {
        id
      }
      userErrors { field message }
    }
  }
`;

const ORDER_EDIT_ADD_VARIANT = `#graphql
  mutation OrderEditAddVariant($id: ID!, $lineItems: [OrderEditAddLineItemInput!]!) {
    orderEditAddVariant(id: $id, lineItems: $lineItems) {
      calculatedOrder {
        id
      }
      userErrors { field message }
    }
  }
`;

const ORDER_EDIT_SET_QUANTITY = `#graphql
  mutation OrderEditSetQuantity($id: ID!, $lineItemId: ID!, $quantity: Int!) {
    orderEditSetQuantity(id: $id, lineItemId: $lineItemId, quantity: $quantity) {
      calculatedOrder {
        id
      }
      userErrors { field message }
    }
  }
`;

const ORDER_EDIT_COMMIT = `#graphql
  mutation OrderEditCommit($id: ID!, $notifyCustomer: Boolean!, $staffNote: String) {
    orderEditCommit(id: $id, notifyCustomer: $notifyCustomer, staffNote: $staffNote) {
      order {
        id
        name
      }
      userErrors { field message }
    }
  }
`;

export type OrderItemModification = {
	type: "add" | "remove" | "change_quantity";
	lineItemId?: string;
	variantId?: string;
	quantity: number;
};

export async function modifyOrderItems(input: {
	orderId: string;
	modifications: OrderItemModification[];
	note: string;
}): Promise<{ orderId: string; orderName: string }> {
	// Begin order edit
	const beginData = await shopifyGraphQL<{
		orderEditBegin: {
			calculatedOrder: { id: string } | null;
			userErrors: UserError[];
		};
	}>(ORDER_EDIT_BEGIN, {
		id: toOrderGid(input.orderId),
	});

	throwIfUserErrors(
		beginData.orderEditBegin.userErrors,
		"Couldn't start order edit",
	);

	const calculatedOrderId = beginData.orderEditBegin.calculatedOrder?.id;
	if (!calculatedOrderId) {
		throw new Error("Failed to begin order edit.");
	}

	// Apply modifications
	for (const mod of input.modifications) {
		if (mod.type === "add" && mod.variantId) {
			await shopifyGraphQL(ORDER_EDIT_ADD_VARIANT, {
				id: calculatedOrderId,
				lineItems: [
					{
						variantId: mod.variantId,
						quantity: mod.quantity,
					},
				],
			});
		} else if (mod.type === "change_quantity" && mod.lineItemId) {
			await shopifyGraphQL(ORDER_EDIT_SET_QUANTITY, {
				id: calculatedOrderId,
				lineItemId: mod.lineItemId,
				quantity: mod.quantity,
			});
		} else if (mod.type === "remove" && mod.lineItemId) {
			// Remove by setting quantity to 0
			await shopifyGraphQL(ORDER_EDIT_SET_QUANTITY, {
				id: calculatedOrderId,
				lineItemId: mod.lineItemId,
				quantity: 0,
			});
		}
	}

	// Commit the edit
	const commitData = await shopifyGraphQL<{
		orderEditCommit: {
			order: { id: string; name: string } | null;
			userErrors: UserError[];
		};
	}>(ORDER_EDIT_COMMIT, {
		id: calculatedOrderId,
		notifyCustomer: false,
		staffNote: input.note,
	});

	throwIfUserErrors(
		commitData.orderEditCommit.userErrors,
		"Couldn't commit order modifications",
	);

	const order = commitData.orderEditCommit.order;
	if (!order) {
		throw new Error("Shopify did not return the modified order.");
	}

	return {
		orderId: order.id,
		orderName: order.name,
	};
}

/* -------------------------------------------------------------------------- */
/*  HOLD / RELEASE FULFILLMENT                                                */
/* -------------------------------------------------------------------------- */

const FULFILLMENT_HOLD = `#graphql
  mutation FulfillmentHold($id: ID!, $reason: FulfillmentHoldReason!, $notes: String) {
    fulfillmentHold(id: $id, reason: $reason, fulfillmentHoldInput: { notifyMerchant: false, reason: $reason, reasonNotes: $notes }) {
      fulfillment {
        id
        status
      }
      userErrors { field message }
    }
  }
`;

const FULFILLMENT_RELEASE_HOLD = `#graphql
  mutation FulfillmentReleaseHold($id: ID!) {
    fulfillmentReleaseHold(id: $id) {
      fulfillment {
        id
        status
      }
      userErrors { field message }
    }
  }
`;

const ORDER_FULFILLMENTS = `#graphql
  query OrderFulfillments($id: ID!) {
    order(id: $id) {
      fulfillments(first: 50) {
        id
        status
      }
    }
  }
`;

export async function holdFulfillment(input: {
	orderId: string;
	reason: string;
}): Promise<{ fulfillmentId: string; status: string }> {
	// Get unfulfilled fulfillments
	const fulfillmentsData = await shopifyGraphQL<{
		order: {
			fulfillments: Array<{ id: string; status: string }>;
		} | null;
	}>(ORDER_FULFILLMENTS, {
		id: toOrderGid(input.orderId),
	});

	const fulfillments = fulfillmentsData.order?.fulfillments ?? [];
	const unfulfilled = fulfillments.find(f => f.status === "PENDING" || f.status === "OPEN");

	if (!unfulfilled) {
		throw new Error("No pending fulfillments found on this order.");
	}

	const data = await shopifyGraphQL<{
		fulfillmentHold: {
			fulfillment: { id: string; status: string } | null;
			userErrors: UserError[];
		};
	}>(FULFILLMENT_HOLD, {
		id: unfulfilled.id,
		reason: "AWAITING_PAYMENT",
		notes: input.reason,
	});

	throwIfUserErrors(
		data.fulfillmentHold.userErrors,
		"Couldn't hold fulfillment",
	);

	const fulfillment = data.fulfillmentHold.fulfillment;
	if (!fulfillment) {
		throw new Error("Shopify did not return the held fulfillment.");
	}

	return {
		fulfillmentId: fulfillment.id,
		status: fulfillment.status,
	};
}

export async function releaseFulfillmentHold(input: {
	orderId: string;
}): Promise<{ fulfillmentId: string; status: string }> {
	// Get held fulfillments
	const fulfillmentsData = await shopifyGraphQL<{
		order: {
			fulfillments: Array<{ id: string; status: string }>;
		} | null;
	}>(ORDER_FULFILLMENTS, {
		id: toOrderGid(input.orderId),
	});

	const fulfillments = fulfillmentsData.order?.fulfillments ?? [];
	const held = fulfillments.find(f => f.status === "ON_HOLD");

	if (!held) {
		throw new Error("No held fulfillments found on this order.");
	}

	const data = await shopifyGraphQL<{
		fulfillmentReleaseHold: {
			fulfillment: { id: string; status: string } | null;
			userErrors: UserError[];
		};
	}>(FULFILLMENT_RELEASE_HOLD, {
		id: held.id,
	});

	throwIfUserErrors(
		data.fulfillmentReleaseHold.userErrors,
		"Couldn't release fulfillment hold",
	);

	const fulfillment = data.fulfillmentReleaseHold.fulfillment;
	if (!fulfillment) {
		throw new Error("Shopify did not return the released fulfillment.");
	}

	return {
		fulfillmentId: fulfillment.id,
		status: fulfillment.status,
	};
}

/* -------------------------------------------------------------------------- */
/*  CREATE DRAFT ORDER WITH PAYMENT LINK                                      */
/* -------------------------------------------------------------------------- */

const DRAFT_ORDER_CREATE_WITH_PAYMENT = `#graphql
  mutation CreateDraftOrderWithPayment($input: DraftOrderInput!) {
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

export async function createDraftOrderWithPayment(input: {
	customerId: string | null;
	lineItems: Array<{
		variantId?: string;
		title?: string;
		quantity: number;
		price: number;
	}>;
	note: string;
	email: string;
}): Promise<{
	draftOrderId: string;
	draftOrderName: string;
	invoiceUrl: string | null;
}> {
	const lineItems = input.lineItems.map(item => {
		if (item.variantId) {
			return {
				variantId: item.variantId,
				quantity: item.quantity,
			};
		}
		return {
			title: item.title ?? "Custom Item",
			quantity: item.quantity,
			originalUnitPriceWithCurrency: {
				amount: item.price.toFixed(2),
				currencyCode: "USD",
			},
		};
	});

	const data = await shopifyGraphQL<{
		draftOrderCreate: {
			draftOrder: {
				id: string;
				name: string;
				invoiceUrl: string | null;
			} | null;
			userErrors: UserError[];
		};
	}>(DRAFT_ORDER_CREATE_WITH_PAYMENT, {
		input: {
			email: input.email,
			note: input.note,
			lineItems,
			...(input.customerId ? { customerId: input.customerId } : {}),
			useCustomerDefaultAddress: true,
		},
	});

	throwIfUserErrors(
		data.draftOrderCreate.userErrors,
		"Couldn't create draft order",
	);

	const draftOrder = data.draftOrderCreate.draftOrder;
	if (!draftOrder) {
		throw new Error("Shopify did not return a draft order.");
	}

	return {
		draftOrderId: draftOrder.id,
		draftOrderName: draftOrder.name,
		invoiceUrl: draftOrder.invoiceUrl,
	};
}

/* -------------------------------------------------------------------------- */
/*  TAG ORDER                                                                 */
/* -------------------------------------------------------------------------- */

const ORDER_TAG = `#graphql
  mutation TagOrder($id: ID!, $tags: [String!]!) {
    tagsAdd(id: $id, tags: $tags) {
      node {
        id
      }
      userErrors { field message }
    }
  }
`;

export async function tagOrder(input: {
	orderId: string;
	tags: string[];
}): Promise<{ orderId: string; tags: string[] }> {
	if (input.tags.length === 0) {
		throw new Error("At least one tag is required.");
	}

	const data = await shopifyGraphQL<{
		tagsAdd: {
			node: { id: string } | null;
			userErrors: UserError[];
		};
	}>(ORDER_TAG, {
		id: toOrderGid(input.orderId),
		tags: input.tags,
	});

	throwIfUserErrors(
		data.tagsAdd.userErrors,
		"Couldn't add tags to order",
	);

	if (!data.tagsAdd.node) {
		throw new Error("Shopify did not return the tagged order.");
	}

	return {
		orderId: data.tagsAdd.node.id,
		tags: input.tags,
	};
}
