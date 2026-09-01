import { shopifyGraphQL } from "./client";

const CUSTOMER_BY_EMAIL = `#graphql
  query CustomerByEmail($identifier: CustomerIdentifierInput!) {
    customer: customerByIdentifier(identifier: $identifier) {
      displayName
      createdAt
      note
      tags
      numberOfOrders
      amountSpent { amount currencyCode }
      productSubscriberStatus
      defaultPhoneNumber { phoneNumber }
      lastOrder { name createdAt }
      statistics {
        predictedSpendTier
        rfmGroup
      }
    }
  }
`;

export type ShopifyCustomer = {
	displayName: string | null;
	createdAt: Date | null;
	note: string | null;
	tags: string[];
	numberOfOrders: number | null;
	amountSpent: number | null;
	currencyCode: string | null;
	productSubscriberStatus: string | null;
	phone: string | null;
	lastOrderName: string | null;
	lastOrderAt: Date | null;
	predictedSpendTier: string | null;
	rfmGroup: string | null;
};

interface ShopifyCustomerNode {
	displayName: string | null;
	createdAt: string | null;
	note: string | null;
	tags: string[] | null;
	numberOfOrders: string | number | null;
	amountSpent: { amount: string; currencyCode: string } | null;
	productSubscriberStatus: string | null;
	defaultPhoneNumber: { phoneNumber: string } | null;
	lastOrder: { name: string | null; createdAt: string | null } | null;
	statistics: {
		predictedSpendTier: string | null;
		rfmGroup: string | null;
	} | null;
}

function parseCount(value: string | number | null | undefined): number | null {
	if (value == null) return null;
	const parsed = typeof value === "number" ? value : Number(value);
	return Number.isFinite(parsed) ? parsed : null;
}

function parseAmount(value: string | null | undefined): number | null {
	if (value == null) return null;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Live Shopify customer record for an email. May be null when the shop has
 * no customer with that address, or when `read_customers` is not granted.
 */
export async function findCustomerByEmail(
	email: string,
): Promise<ShopifyCustomer | null> {
	const trimmed = email.trim().toLowerCase();
	if (!trimmed) return null;

	const data = await shopifyGraphQL<{ customer: ShopifyCustomerNode | null }>(
		CUSTOMER_BY_EMAIL,
		{ identifier: { emailAddress: trimmed } },
	);

	const node = data.customer;
	if (!node) return null;

	return {
		displayName: node.displayName?.trim() || null,
		createdAt: node.createdAt ? new Date(node.createdAt) : null,
		note: node.note?.trim() || null,
		tags: node.tags ?? [],
		numberOfOrders: parseCount(node.numberOfOrders),
		amountSpent: parseAmount(node.amountSpent?.amount),
		currencyCode: node.amountSpent?.currencyCode ?? null,
		productSubscriberStatus: node.productSubscriberStatus?.toLowerCase() ?? null,
		phone: node.defaultPhoneNumber?.phoneNumber ?? null,
		lastOrderName: node.lastOrder?.name ?? null,
		lastOrderAt: node.lastOrder?.createdAt
			? new Date(node.lastOrder.createdAt)
			: null,
		predictedSpendTier: node.statistics?.predictedSpendTier?.toLowerCase() ?? null,
		rfmGroup: node.statistics?.rfmGroup ?? null,
	};
}
