import { currentBrand, currentWorkspaceId } from "@/lib/workspace";
import { isShopifyConnected, shopifyGraphQL } from "@/lib/shopify/client";
import {
	customersFromShopify,
	localWholesaleCustomers,
} from "./rules";
import type {
	ShopifyWholesaleCustomer,
	WholesaleState,
} from "./types";

const PAGE = 250;
const MAX_PAGES = 80;
const CACHE_TTL_MS = 60_000;

const CUSTOMERS_QUERY_BASIC = `#graphql
  query WholesaleCustomers($first: Int!, $after: String) {
    customers(first: $first, after: $after, sortKey: ID) {
      nodes {
        id
        firstName
        lastName
        displayName
        defaultEmailAddress { emailAddress }
        tags
        taxExempt
        numberOfOrders
        amountSpent { amount }
        defaultAddress { company address1 city provinceCode }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

type PageInfo = { hasNextPage: boolean; endCursor: string | null };

type CustomerNode = {
	id: string;
	firstName: string | null;
	lastName: string | null;
	displayName: string | null;
	defaultEmailAddress: { emailAddress: string | null } | null;
	tags: string[] | null;
	taxExempt: boolean | null;
	numberOfOrders: string | number | null;
	amountSpent: { amount: string } | null;
	defaultAddress: {
		company: string | null;
		address1: string | null;
		city: string | null;
		provinceCode: string | null;
	} | null;
	companyContactProfiles?: Array<{
		id: string;
		company: { id: string; name: string | null } | null;
	}> | null;
};

const customerCache = new Map<
	string,
	{ at: number; customers: ShopifyWholesaleCustomer[] }
>();
const inflight = new Map<string, Promise<ShopifyWholesaleCustomer[]>>();

function cacheKey(): string {
	const workspaceId = currentWorkspaceId() || "workspace";
	const shop = currentBrand()?.shopifyShopDomain || "shop";
	return `${workspaceId}:${shop}`;
}

function addressLine(node: CustomerNode): string {
	const address = node.defaultAddress;
	if (!address) return "";
	return [address.address1, address.city, address.provinceCode]
		.filter(Boolean)
		.join(", ");
}

function toLiveCustomer(node: CustomerNode): ShopifyWholesaleCustomer {
	const email =
		node.defaultEmailAddress?.emailAddress?.trim().toLowerCase() || "";
	const companyNames = (node.companyContactProfiles ?? [])
		.map((profile) => profile.company?.name?.trim() || "")
		.filter(Boolean);
	const company = companyNames[0] || node.defaultAddress?.company || "";
	const name =
		company ||
		node.displayName ||
		`${node.firstName ?? ""} ${node.lastName ?? ""}`.trim() ||
		email ||
		node.id;
	return {
		id: node.id,
		email,
		name,
		company,
		tags: node.tags ?? [],
		orders: Number(node.numberOfOrders) || 0,
		spent: Number(node.amountSpent?.amount) || 0,
		city: node.defaultAddress?.city || "",
		address: addressLine(node),
		taxExempt: Boolean(node.taxExempt),
		companyNames,
	};
}

async function paginateCustomers(
	query: string,
): Promise<ShopifyWholesaleCustomer[]> {
	const customers: ShopifyWholesaleCustomer[] = [];
	let after: string | null = null;
	for (let page = 0; page < MAX_PAGES; page++) {
		const data: {
			customers: { nodes: CustomerNode[]; pageInfo: PageInfo };
		} = await shopifyGraphQL(query, { first: PAGE, after });
		for (const node of data.customers.nodes) {
			customers.push(toLiveCustomer(node));
		}
		if (!data.customers.pageInfo.hasNextPage) break;
		after = data.customers.pageInfo.endCursor;
		if (!after) break;
	}
	return customers;
}

export async function fetchShopifyWholesaleCustomers(
	refresh = false,
): Promise<ShopifyWholesaleCustomer[]> {
	const key = cacheKey();
	const cached = customerCache.get(key);
	if (!refresh && cached && Date.now() - cached.at < CACHE_TTL_MS) {
		return cached.customers;
	}
	const pending = inflight.get(key);
	if (pending) return pending;
	const work = (async () => {
		try {
			const customers = await paginateCustomers(CUSTOMERS_QUERY_BASIC);
			customerCache.set(key, { at: Date.now(), customers });
			return customers;
		} catch (error) {
			if (cached) return cached.customers;
			throw error;
		} finally {
			inflight.delete(key);
		}
	})();
	inflight.set(key, work);
	return work;
}

export async function withLiveShopifyCustomers(
	saved: WholesaleState,
	options?: { refreshShopify?: boolean },
): Promise<WholesaleState> {
	if (!saved.sync.shopConnected) {
		return {
			...saved,
			customers: localWholesaleCustomers(saved.customers),
		};
	}
	if (!(await isShopifyConnected())) {
		return {
			...saved,
			customers: localWholesaleCustomers(saved.customers),
			sync: { ...saved.sync, shopConnected: false, shopDomain: null },
		};
	}
	const live = await fetchShopifyWholesaleCustomers(options?.refreshShopify);
	return {
		...saved,
		customers: customersFromShopify({
			live,
			saved: saved.customers,
		}),
		sync: {
			...saved.sync,
			lastSyncedAt: new Date().toISOString(),
		},
	};
}
