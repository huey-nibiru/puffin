import { isShopifyConnected, shopifyGraphQL } from "@/lib/shopify/client";
import { csvCustomerId } from "./rules";
import {
	findCustomerByEmail,
	getCustomerByExternalId,
	setSyncState,
	upsertShopifyCustomer,
} from "./store";
import type { WholesaleCustomer } from "./types";

const PAGE = 250;
const MAX_PAGES = 100;

const CUSTOMERS_QUERY = `#graphql
  query WholesaleCustomers($first: Int!, $after: String) {
    customers(first: $first, after: $after, sortKey: ID) {
      nodes {
        id
        firstName
        lastName
        displayName
        defaultEmailAddress { emailAddress }
        tags
        numberOfOrders
        amountSpent { amount }
        defaultAddress { company address1 city provinceCode }
        updatedAt
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const ORDERS_QUERY = `#graphql
  query WholesaleOrders($first: Int!, $after: String) {
    orders(first: $first, after: $after, sortKey: ID) {
      nodes {
        id
        name
        processedAt
        totalPriceSet { shopMoney { amount } }
        customer {
          id
          defaultEmailAddress { emailAddress }
        }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

type CustomerNode = {
	id: string;
	firstName: string | null;
	lastName: string | null;
	displayName: string | null;
	defaultEmailAddress: { emailAddress: string | null } | null;
	tags: string[] | null;
	numberOfOrders: string | number | null;
	amountSpent: { amount: string } | null;
	defaultAddress: {
		company: string | null;
		address1: string | null;
		city: string | null;
		provinceCode: string | null;
	} | null;
};

type OrderNode = {
	id: string;
	name: string | null;
	processedAt: string | null;
	totalPriceSet: { shopMoney: { amount: string } | null } | null;
	customer: {
		id: string;
		defaultEmailAddress: { emailAddress: string | null } | null;
	} | null;
};

type PageInfo = { hasNextPage: boolean; endCursor: string | null };

function shopifyNumericId(gid: string | null | undefined): string | null {
	if (!gid) return null;
	const parts = gid.split("/");
	return parts[parts.length - 1] || gid;
}

function customerEmail(node: CustomerNode): string {
	return node.defaultEmailAddress?.emailAddress?.trim().toLowerCase() || "";
}

function addressLine(node: CustomerNode): string {
	const address = node.defaultAddress;
	if (!address) return "";
	return [address.address1, address.city, address.provinceCode]
		.filter(Boolean)
		.join(", ");
}

async function paginate<T>(
	query: string,
	pick: (data: unknown) => { nodes: T[]; pageInfo: PageInfo },
): Promise<T[]> {
	const out: T[] = [];
	let after: string | null = null;
	for (let page = 0; page < MAX_PAGES; page++) {
		const data = await shopifyGraphQL<unknown>(query, {
			first: PAGE,
			after,
		});
		const connection = pick(data);
		out.push(...connection.nodes);
		if (!connection.pageInfo.hasNextPage || !connection.pageInfo.endCursor) {
			break;
		}
		after = connection.pageInfo.endCursor;
	}
	return out;
}

export async function syncShopifyWholesale(): Promise<{
	customers: number;
	orders: number;
}> {
	if (!(await isShopifyConnected())) {
		throw new Error("Connect a Shopify store before syncing");
	}
	await setSyncState({ status: "syncing", lastError: null });
	try {
		const customers = await paginate<CustomerNode>(CUSTOMERS_QUERY, (data) => {
			const connection = (
				data as {
					customers: { nodes: CustomerNode[]; pageInfo: PageInfo };
				}
			).customers;
			return connection;
		});
		const orders = await paginate<OrderNode>(ORDERS_QUERY, (data) => {
			const connection = (
				data as { orders: { nodes: OrderNode[]; pageInfo: PageInfo } }
			).orders;
			return connection;
		});

		const ordersByCustomer = new Map<
			string,
			{ ids: string[]; spent: number }
		>();
		for (const order of orders) {
			const key =
				shopifyNumericId(order.customer?.id) ||
				order.customer?.defaultEmailAddress?.emailAddress?.toLowerCase() ||
				"";
			if (!key) continue;
			const current = ordersByCustomer.get(key) ?? { ids: [], spent: 0 };
			if (order.name && !current.ids.includes(order.name)) {
				current.ids.push(order.name);
				current.spent += Number(order.totalPriceSet?.shopMoney?.amount) || 0;
			}
			ordersByCustomer.set(key, current);
		}

		for (const node of customers) {
			const email = customerEmail(node);
			const shopifyId = shopifyNumericId(node.id);
			const orderStats =
				(shopifyId && ordersByCustomer.get(shopifyId)) ||
				(email && ordersByCustomer.get(email)) ||
				null;
			const name =
				node.defaultAddress?.company ||
				node.displayName ||
				`${node.firstName ?? ""} ${node.lastName ?? ""}`.trim() ||
				email ||
				shopifyId ||
				"Customer";
			await upsertShopifyCustomer({
				email: email || `${shopifyId}@shopify.invalid`,
				shopifyCustomerId: shopifyId,
				name,
				company: node.defaultAddress?.company || "",
				tags: (node.tags ?? []).join(", "),
				orders: Number(node.numberOfOrders) || orderStats?.ids.length || 0,
				orderIds: orderStats?.ids ?? [],
				spent: Number(node.amountSpent?.amount) || orderStats?.spent || 0,
				area: node.defaultAddress?.city || "",
				address: addressLine(node),
				source: "Shopify sync",
			});
		}

		await setSyncState({
			status: "idle",
			lastError: null,
			lastSyncedAt: new Date(),
		});
		return { customers: customers.length, orders: orders.length };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		await setSyncState({ status: "error", lastError: message });
		throw error;
	}
}

export async function applyCustomerWebhook(payload: {
	id?: number | string;
	email?: string | null;
	first_name?: string | null;
	last_name?: string | null;
	tags?: string | null;
	orders_count?: number | null;
	total_spent?: string | number | null;
	default_address?: {
		company?: string | null;
		address1?: string | null;
		city?: string | null;
		province_code?: string | null;
	} | null;
}): Promise<void> {
	const shopifyId = payload.id != null ? String(payload.id) : null;
	const email = payload.email?.trim().toLowerCase() || "";
	if (!email && !shopifyId) return;
	const address = payload.default_address;
	await upsertShopifyCustomer({
		email: email || `${shopifyId}@shopify.invalid`,
		shopifyCustomerId: shopifyId,
		name:
			address?.company ||
			`${payload.first_name ?? ""} ${payload.last_name ?? ""}`.trim() ||
			email,
		company: address?.company || "",
		tags: payload.tags || "",
		orders: Number(payload.orders_count) || 0,
		spent: Number(payload.total_spent) || 0,
		area: address?.city || "",
		address: [address?.address1, address?.city, address?.province_code]
			.filter(Boolean)
			.join(", "),
		source: "Shopify sync",
	});
}

export async function applyOrderWebhook(payload: {
	name?: string | null;
	total_price?: string | number | null;
	email?: string | null;
	customer?: {
		id?: number | string;
		email?: string | null;
	} | null;
}): Promise<void> {
	const email =
		payload.customer?.email?.trim().toLowerCase() ||
		payload.email?.trim().toLowerCase() ||
		"";
	const shopifyId =
		payload.customer?.id != null ? String(payload.customer.id) : null;
	const existing =
		(email ? await findCustomerByEmail(email) : null) ??
		(shopifyId ? await getCustomerByExternalId(csvCustomerId(email)) : null) ??
		(shopifyId
			? await getCustomerByExternalId(shopifyId)
			: null);
	const orderName = payload.name || "";
	const prevIds = existing?.orderIds ?? [];
	const already = orderName ? prevIds.includes(orderName) : false;
	const nextIds = orderName
		? [...new Set([...prevIds, orderName])].slice(-200)
		: prevIds;
	const spent = already
		? existing?.spent || 0
		: (existing?.spent || 0) + (Number(payload.total_price) || 0);
	await upsertShopifyCustomer({
		email: email || existing?.email || `${shopifyId}@shopify.invalid`,
		shopifyCustomerId: shopifyId ?? existing?.shopifyCustomerId,
		name: existing?.name,
		company: existing?.company,
		tags: existing?.tags,
		orders: nextIds.length || existing?.orders || 0,
		orderIds: nextIds,
		spent,
		area: existing?.area,
		address: existing?.address,
		source: existing?.source || "Shopify sync",
	});
}

export type { WholesaleCustomer };
