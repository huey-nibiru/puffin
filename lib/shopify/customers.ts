import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { createTtlCache } from "@/lib/ttl-cache";
import { workspaceIdForQuery } from "@/lib/workspace";
import { isShopifyConnected, shopifyGraphQL } from "./client";

const CUSTOMER_BY_EMAIL = `#graphql
  query CustomerByEmail($identifier: CustomerIdentifierInput!) {
    customer: customerByIdentifier(identifier: $identifier) {
      id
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
	id: string;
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
	id: string;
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
const ALL_CUSTOMERS_SEGMENT = "number_of_orders >= 0";
const CUSTOMER_LIST_PAGE_SIZE = 100;

const SEARCH_CUSTOMERS = `#graphql
  query SearchCustomers(
    $first: Int
    $after: String
    $last: Int
    $before: String
    $query: String!
  ) {
    customers(
      first: $first
      after: $after
      last: $last
      before: $before
      query: $query
      sortKey: RELEVANCE
    ) {
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      edges {
        node {
          id
          displayName
          firstName
          lastName
          numberOfOrders
          amountSpent { amount currencyCode }
          defaultEmailAddress { emailAddress marketingState }
          defaultAddress {
            city
            provinceCode
            country
          }
        }
      }
    }
    customersCount(query: $query) {
      count
    }
  }
`;

const SEARCH_CUSTOMERS_PUBLIC = `#graphql
  query SearchCustomersPublic(
    $first: Int
    $after: String
    $last: Int
    $before: String
    $query: String!
  ) {
    customers(
      first: $first
      after: $after
      last: $last
      before: $before
      query: $query
      sortKey: RELEVANCE
    ) {
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      edges {
        node {
          id
          displayName
          firstName
          lastName
          numberOfOrders
          amountSpent { amount currencyCode }
        }
      }
    }
    customersCount(query: $query) {
      count
    }
  }
`;

const LIST_CUSTOMERS = `#graphql
  query ListCustomers(
    $first: Int
    $after: String
    $last: Int
    $before: String
    $query: String!
    $sortKey: String
    $reverse: Boolean
  ) {
    customerSegmentMembers(
      first: $first
      after: $after
      last: $last
      before: $before
      query: $query
      sortKey: $sortKey
      reverse: $reverse
    ) {
      totalCount
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      edges {
        node {
          id
          displayName
          firstName
          lastName
          numberOfOrders
          amountSpent { amount currencyCode }
          defaultEmailAddress { emailAddress marketingState }
          defaultAddress {
            city
            provinceCode
            country
          }
        }
      }
    }
  }
`;

export type CustomerListSort = "orders" | "spent";
export type CustomerListDirection = "asc" | "desc";
export type EmailSubscription = "subscribed" | "unsubscribed";

export type ListedCustomer = {
	id: string;
	name: string;
	email: string | null;
	emailSubscription: EmailSubscription;
	location: string | null;
	orderCount: number;
	amountSpent: number;
	currencyCode: string;
};

export type ListedCustomersPage = {
	customers: ListedCustomer[];
	totalCount: number;
	storeCount: number | null;
	restricted: boolean;
	pageInfo: {
		hasNextPage: boolean;
		hasPreviousPage: boolean;
		startCursor: string | null;
		endCursor: string | null;
	};
};

interface ListedCustomerNode {
	id: string;
	displayName: string | null;
	firstName: string | null;
	lastName: string | null;
	numberOfOrders: string | number | null;
	amountSpent: { amount: string; currencyCode: string } | null;
	defaultEmailAddress: {
		emailAddress: string | null;
		marketingState: string | null;
	} | null;
	defaultAddress: {
		city: string | null;
		provinceCode: string | null;
		country: string | null;
	} | null;
}

function customerName(node: ListedCustomerNode): string {
	const display = node.displayName?.trim();
	if (display) return display;
	const combined = [node.firstName, node.lastName]
		.map((part) => part?.trim())
		.filter(Boolean)
		.join(" ");
	return combined || "—";
}

function emailSubscription(
	state: string | null | undefined,
): EmailSubscription {
	return state?.toUpperCase() === "SUBSCRIBED" ? "subscribed" : "unsubscribed";
}

function formatLocation(
	address: ListedCustomerNode["defaultAddress"],
): string | null {
	if (!address) return null;
	const city = address.city?.trim() || null;
	const province = address.provinceCode?.trim() || null;
	const country = address.country?.trim() || null;
	if (city && province) return `${city}, ${province}`;
	if (city && country) return `${city}, ${country}`;
	return city || province || country;
}

function mapListedCustomer(node: ListedCustomerNode): ListedCustomer {
	return {
		id: node.id,
		name: customerName(node),
		email: node.defaultEmailAddress?.emailAddress?.trim() || null,
		emailSubscription: emailSubscription(
			node.defaultEmailAddress?.marketingState,
		),
		location: formatLocation(node.defaultAddress),
		orderCount: parseCount(node.numberOfOrders) ?? 0,
		amountSpent: parseAmount(node.amountSpent?.amount) ?? 0,
		currencyCode: node.amountSpent?.currencyCode ?? "USD",
	};
}

/**
 * Paginated Shopify customers for the Store customers table. Sorted by
 * order count or lifetime spend via customerSegmentMembers.
 */
export async function listCustomers(options: {
	search?: string | null;
	sort?: CustomerListSort;
	direction?: CustomerListDirection;
	after?: string | null;
	before?: string | null;
	pageSize?: number;
} = {}): Promise<ListedCustomersPage> {
	const pageSize = options.pageSize ?? CUSTOMER_LIST_PAGE_SIZE;
	const sort = options.sort ?? "spent";
	const reverse = (options.direction ?? "desc") === "desc";
	const before = options.before?.trim() || null;
	const after = options.after?.trim() || null;
	const search = options.search?.trim() || null;
	const cacheKey = [
		search ?? "",
		sort,
		reverse ? "desc" : "asc",
		before ?? "",
		after ?? "",
		String(pageSize),
	].join(":");

	return listedCustomersCache.get(cacheKey, () =>
		loadListedCustomers({ search, sort, reverse, after, before, pageSize }),
	);
}

async function loadListedCustomers(options: {
	search: string | null;
	sort: CustomerListSort;
	reverse: boolean;
	after: string | null;
	before: string | null;
	pageSize: number;
}): Promise<ListedCustomersPage> {
	const { search, sort, reverse, after, before, pageSize } = options;

	if (search) {
		return searchCustomers({
			search,
			sort,
			reverse,
			after,
			before,
			pageSize,
		});
	}

	const sortKey = sort === "orders" ? "number_of_orders" : "amount_spent";
	const variables: Record<string, unknown> = {
		query: ALL_CUSTOMERS_SEGMENT,
		sortKey,
		reverse,
	};
	if (before) {
		variables.last = pageSize;
		variables.before = before;
	} else {
		variables.first = pageSize;
		if (after) variables.after = after;
	}

	try {
		const data = await shopifyGraphQL<{
			customerSegmentMembers: {
				totalCount: number;
				pageInfo: {
					hasNextPage: boolean;
					hasPreviousPage: boolean;
					startCursor: string | null;
					endCursor: string | null;
				};
				edges: { node: ListedCustomerNode }[];
			};
		}>(LIST_CUSTOMERS, variables);

		const connection = data.customerSegmentMembers;
		return {
			customers: connection.edges.map((edge) => mapListedCustomer(edge.node)),
			totalCount: connection.totalCount,
			storeCount: connection.totalCount,
			restricted: false,
			pageInfo: connection.pageInfo,
		};
	} catch (error) {
		if (!isProtectedCustomerError(error)) throw error;
		return listCustomersFallback({
			search: null,
			sort,
			reverse,
			after,
			before,
			pageSize,
		});
	}
}

function isProtectedCustomerError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : "";
	return /not approved|access denied|protected|Customer object|CustomerSegmentMember/i.test(
		message,
	);
}

async function shopifyCustomerCount(): Promise<number | null> {
	try {
		const data = await shopifyGraphQL<{
			customersCount: { count: number } | null;
		}>(`{ customersCount { count } }`);
		return data.customersCount?.count ?? null;
	} catch {
		return null;
	}
}

function deskCursor(offset: number): string {
	return `desk:${offset}`;
}

function deskOffset(cursor: string | null): number {
	if (!cursor?.startsWith("desk:")) return 0;
	const value = Number(cursor.slice(5));
	return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

async function listDeskCustomers(options: {
	search: string | null;
	sort: CustomerListSort;
	reverse: boolean;
	after: string | null;
	before: string | null;
	pageSize: number;
}): Promise<ListedCustomersPage> {
	const workspaceId = await workspaceIdForQuery();
	const storeCount = await shopifyCustomerCount();
	if (!workspaceId) {
		return {
			customers: [],
			totalCount: 0,
			storeCount,
			restricted: true,
			pageInfo: {
				hasNextPage: false,
				hasPreviousPage: false,
				startCursor: null,
				endCursor: null,
			},
		};
	}

	const rows = await db
		.select({
			email: sql<string>`lower(${tickets.customerEmail})`,
			name: sql<string | null>`max(${tickets.customerName})`,
			ticketCount: sql<number>`count(*)::int`,
		})
		.from(tickets)
		.where(eq(tickets.workspaceId, workspaceId))
		.groupBy(sql`lower(${tickets.customerEmail})`);

	const needle = options.search?.trim().toLowerCase() ?? "";
	const customers = sortListedCustomers(
		rows
			.map((row) => ({
				id: `desk:${row.email}`,
				name: row.name?.trim() || row.email,
				email: row.email,
				emailSubscription: "unsubscribed" as const,
				location: null,
				orderCount: row.ticketCount,
				amountSpent: 0,
				currencyCode: "USD",
			}))
			.filter((customer) => {
				if (!needle) return true;
				return (
					customer.name.toLowerCase().includes(needle) ||
					(customer.email ?? "").includes(needle)
				);
			}),
		options.sort,
		options.reverse,
	);

	let start = 0;
	if (options.before) {
		start = Math.max(0, deskOffset(options.before) - options.pageSize);
	} else if (options.after) {
		start = deskOffset(options.after);
	}
	const page = customers.slice(start, start + options.pageSize);
	const end = start + page.length;

	return {
		customers: page,
		totalCount: customers.length,
		storeCount,
		restricted: true,
		pageInfo: {
			hasNextPage: end < customers.length,
			hasPreviousPage: start > 0,
			startCursor: page.length ? deskCursor(start) : null,
			endCursor: page.length ? deskCursor(end) : null,
		},
	};
}

const LIST_CUSTOMERS_FALLBACK = `#graphql
  query ListCustomersFallback(
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    customers(
      first: $first
      after: $after
      last: $last
      before: $before
      sortKey: UPDATED_AT
    ) {
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      edges {
        node {
          id
          displayName
          firstName
          lastName
          numberOfOrders
          amountSpent { amount currencyCode }
          defaultEmailAddress { emailAddress marketingState }
          defaultAddress {
            city
            provinceCode
            country
          }
        }
      }
    }
    customersCount {
      count
    }
  }
`;

async function listCustomersFallback(options: {
	search: string | null;
	sort: CustomerListSort;
	reverse: boolean;
	after: string | null;
	before: string | null;
	pageSize: number;
}): Promise<ListedCustomersPage> {
	const variables: Record<string, unknown> = {};
	if (options.before) {
		variables.last = options.pageSize;
		variables.before = options.before;
	} else {
		variables.first = options.pageSize;
		if (options.after) variables.after = options.after;
	}

	let data: {
		customers: {
			pageInfo: {
				hasNextPage: boolean;
				hasPreviousPage: boolean;
				startCursor: string | null;
				endCursor: string | null;
			};
			edges: { node: ListedCustomerNode }[];
		};
		customersCount: { count: number } | null;
	};
	try {
		data = await shopifyGraphQL(LIST_CUSTOMERS_FALLBACK, variables);
	} catch (error) {
		if (!isProtectedCustomerError(error)) throw error;
		try {
			data = await shopifyGraphQL(LIST_CUSTOMERS_FALLBACK_PUBLIC, variables);
		} catch (publicError) {
			if (!isProtectedCustomerError(publicError)) throw publicError;
			return listDeskCustomers(options);
		}
	}

	const customers = sortListedCustomers(
		data.customers.edges.map((edge) => mapListedCustomer(edge.node)),
		options.sort,
		options.reverse,
	);
	return {
		customers,
		totalCount: data.customersCount?.count ?? customers.length,
		storeCount: data.customersCount?.count ?? customers.length,
		restricted: false,
		pageInfo: data.customers.pageInfo,
	};
}

const LIST_CUSTOMERS_FALLBACK_PUBLIC = `#graphql
  query ListCustomersFallbackPublic(
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    customers(
      first: $first
      after: $after
      last: $last
      before: $before
      sortKey: UPDATED_AT
    ) {
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      edges {
        node {
          id
          displayName
          firstName
          lastName
          numberOfOrders
          amountSpent { amount currencyCode }
        }
      }
    }
    customersCount {
      count
    }
  }
`;

function toShopifyCustomerQuery(term: string): string {
	const safe = term.replace(/["\\]/g, "").slice(0, 120);
	if (safe.includes("@")) return `email:"${safe}"`;
	return safe;
}

function sortListedCustomers(
	customers: ListedCustomer[],
	sort: CustomerListSort,
	reverse: boolean,
): ListedCustomer[] {
	return [...customers].sort((a, b) => {
		const cmp =
			sort === "orders"
				? a.orderCount - b.orderCount
				: a.amountSpent - b.amountSpent;
		return reverse ? -cmp : cmp;
	});
}

async function searchCustomers(options: {
	search: string;
	sort: CustomerListSort;
	reverse: boolean;
	after: string | null;
	before: string | null;
	pageSize: number;
}): Promise<ListedCustomersPage> {
	const variables: Record<string, unknown> = {
		query: toShopifyCustomerQuery(options.search),
	};
	if (options.before) {
		variables.last = options.pageSize;
		variables.before = options.before;
	} else {
		variables.first = options.pageSize;
		if (options.after) variables.after = options.after;
	}

	let data: {
		customers: {
			pageInfo: {
				hasNextPage: boolean;
				hasPreviousPage: boolean;
				startCursor: string | null;
				endCursor: string | null;
			};
			edges: { node: ListedCustomerNode }[];
		};
		customersCount: { count: number } | null;
	};
	try {
		data = await shopifyGraphQL(SEARCH_CUSTOMERS, variables);
	} catch (error) {
		if (!isProtectedCustomerError(error)) throw error;
		try {
			data = await shopifyGraphQL(SEARCH_CUSTOMERS_PUBLIC, variables);
		} catch (publicError) {
			if (!isProtectedCustomerError(publicError)) throw publicError;
			return listDeskCustomers(options);
		}
	}

	const customers = sortListedCustomers(
		data.customers.edges.map((edge) => mapListedCustomer(edge.node)),
		options.sort,
		options.reverse,
	);
	return {
		customers,
		totalCount: data.customersCount?.count ?? customers.length,
		storeCount: data.customersCount?.count ?? customers.length,
		restricted: false,
		pageInfo: data.customers.pageInfo,
	};
}

const customerByEmailCache = createTtlCache<ShopifyCustomer | null>(60_000, 80);
const listedCustomersCache = createTtlCache<ListedCustomersPage>(30_000, 40);

export async function findCustomerByEmail(
	email: string,
): Promise<ShopifyCustomer | null> {
	const trimmed = email.trim().toLowerCase();
	if (!trimmed) return null;
	if (!(await isShopifyConnected())) return null;

	return customerByEmailCache.get(trimmed, async () => {
		const data = await shopifyGraphQL<{ customer: ShopifyCustomerNode | null }>(
			CUSTOMER_BY_EMAIL,
			{ identifier: { emailAddress: trimmed } },
		);

		const node = data.customer;
		if (!node) return null;

		return {
			id: node.id,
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
	});
}
