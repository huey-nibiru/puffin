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

const PAGE = 50;
const MAX_PAGES = 80;
const CACHE_TTL_MS = 60_000;

const COMPANIES_QUERY = `#graphql
  query WholesaleCompanies($first: Int!, $after: String) {
    companies(first: $first, after: $after, sortKey: ID) {
      nodes {
        id
        name
        ordersCount { count }
        totalSpent { amount }
        mainContact {
          customer {
            id
            displayName
            defaultEmailAddress { emailAddress }
          }
        }
        locations(first: 1) {
          nodes {
            shippingAddress { address1 city zoneCode province }
            billingAddress { address1 city zoneCode province }
          }
        }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

type PageInfo = { hasNextPage: boolean; endCursor: string | null };

type CompanyAddress = {
	address1: string | null;
	city: string | null;
	zoneCode: string | null;
	province: string | null;
} | null;

type CompanyNode = {
	id: string;
	name: string | null;
	ordersCount: { count: number } | null;
	totalSpent: { amount: string } | null;
	mainContact: {
		customer: {
			id: string;
			displayName: string | null;
			defaultEmailAddress: { emailAddress: string | null } | null;
		} | null;
	} | null;
	locations: {
		nodes: Array<{
			shippingAddress: CompanyAddress;
			billingAddress: CompanyAddress;
		}>;
	} | null;
};

const companyCache = new Map<
	string,
	{ at: number; customers: ShopifyWholesaleCustomer[] }
>();
const inflight = new Map<string, Promise<ShopifyWholesaleCustomer[]>>();

function cacheKey(): string {
	const workspaceId = currentWorkspaceId() || "workspace";
	const shop = currentBrand()?.shopifyShopDomain || "shop";
	return `${workspaceId}:${shop}`;
}

function companyAddress(node: CompanyNode): CompanyAddress {
	const location = node.locations?.nodes[0];
	return location?.shippingAddress || location?.billingAddress || null;
}

function addressLine(address: CompanyAddress): string {
	if (!address) return "";
	return [address.address1, address.city, address.zoneCode || address.province]
		.filter(Boolean)
		.join(", ");
}

function toLiveCompany(node: CompanyNode): ShopifyWholesaleCustomer {
	const company = node.name?.trim() || "";
	const email =
		node.mainContact?.customer?.defaultEmailAddress?.emailAddress
			?.trim()
			.toLowerCase() || "";
	const address = companyAddress(node);
	return {
		id: node.id,
		email,
		name: company || node.mainContact?.customer?.displayName || email || node.id,
		company,
		tags: [],
		orders: Number(node.ordersCount?.count) || 0,
		spent: Number(node.totalSpent?.amount) || 0,
		city: address?.city || "",
		address: addressLine(address),
		taxExempt: false,
		companyNames: company ? [company] : [],
	};
}

async function paginateCompanies(): Promise<ShopifyWholesaleCustomer[]> {
	const companies: ShopifyWholesaleCustomer[] = [];
	let after: string | null = null;
	for (let page = 0; page < MAX_PAGES; page++) {
		const data: {
			companies: { nodes: CompanyNode[]; pageInfo: PageInfo };
		} = await shopifyGraphQL(COMPANIES_QUERY, { first: PAGE, after });
		for (const node of data.companies.nodes) {
			companies.push(toLiveCompany(node));
		}
		if (!data.companies.pageInfo.hasNextPage) break;
		after = data.companies.pageInfo.endCursor;
		if (!after) break;
	}
	return companies;
}

export async function fetchShopifyWholesaleCustomers(
	refresh = false,
): Promise<ShopifyWholesaleCustomer[]> {
	const key = cacheKey();
	const cached = companyCache.get(key);
	if (!refresh && cached && Date.now() - cached.at < CACHE_TTL_MS) {
		return cached.customers;
	}
	const pending = inflight.get(key);
	if (pending) return pending;
	const work = (async () => {
		try {
			const customers = await paginateCompanies();
			companyCache.set(key, { at: Date.now(), customers });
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
