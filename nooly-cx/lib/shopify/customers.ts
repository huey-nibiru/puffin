import { shopifyGraphQL } from "./client";

const CUSTOMER_BY_EMAIL = `#graphql
  query CustomerByEmail($identifier: CustomerIdentifierInput!) {
    customer: customerByIdentifier(identifier: $identifier) {
      firstName
      lastName
      displayName
      createdAt
      note
      tags
      numberOfOrders
      amountSpent { amount currencyCode }
      productSubscriberStatus
      defaultPhoneNumber { phoneNumber }
      defaultAddress {
        address1
        address2
        city
        provinceCode
        zip
      }
      lastOrder { name createdAt }
      statistics {
        predictedSpendTier
        rfmGroup
      }
    }
  }
`;

export type ShopifyMailingAddress = {
	address1: string | null;
	address2: string | null;
	city: string | null;
	provinceCode: string | null;
	zip: string | null;
};

export type ShopifyCustomer = {
	firstName: string | null;
	lastName: string | null;
	displayName: string | null;
	createdAt: Date | null;
	note: string | null;
	tags: string[];
	numberOfOrders: number | null;
	amountSpent: number | null;
	currencyCode: string | null;
	productSubscriberStatus: string | null;
	phone: string | null;
	defaultAddress: ShopifyMailingAddress | null;
	lastOrderName: string | null;
	lastOrderAt: Date | null;
	predictedSpendTier: string | null;
	rfmGroup: string | null;
};

interface ShopifyCustomerNode {
	firstName: string | null;
	lastName: string | null;
	displayName: string | null;
	createdAt: string | null;
	note: string | null;
	tags: string[] | null;
	numberOfOrders: string | number | null;
	amountSpent: { amount: string; currencyCode: string } | null;
	productSubscriberStatus: string | null;
	defaultPhoneNumber: { phoneNumber: string } | null;
	defaultAddress: ShopifyMailingAddress | null;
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
		firstName: node.firstName?.trim() || null,
		lastName: node.lastName?.trim() || null,
		displayName: node.displayName?.trim() || null,
		createdAt: node.createdAt ? new Date(node.createdAt) : null,
		note: node.note?.trim() || null,
		tags: node.tags ?? [],
		numberOfOrders: parseCount(node.numberOfOrders),
		amountSpent: parseAmount(node.amountSpent?.amount),
		currencyCode: node.amountSpent?.currencyCode ?? null,
		productSubscriberStatus: node.productSubscriberStatus?.toLowerCase() ?? null,
		phone: node.defaultPhoneNumber?.phoneNumber ?? null,
		defaultAddress: node.defaultAddress
			? {
					address1: node.defaultAddress.address1?.trim() || null,
					address2: node.defaultAddress.address2?.trim() || null,
					city: node.defaultAddress.city?.trim() || null,
					provinceCode: node.defaultAddress.provinceCode?.trim() || null,
					zip: node.defaultAddress.zip?.trim() || null,
				}
			: null,
		lastOrderName: node.lastOrder?.name ?? null,
		lastOrderAt: node.lastOrder?.createdAt
			? new Date(node.lastOrder.createdAt)
			: null,
		predictedSpendTier: node.statistics?.predictedSpendTier?.toLowerCase() ?? null,
		rfmGroup: node.statistics?.rfmGroup ?? null,
	};
}
