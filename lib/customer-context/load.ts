import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { customerContextEmails, customerContexts } from "@/db/schema";
import { isShopifyConnected } from "@/lib/shopify/client";
import { findCustomerByEmail } from "@/lib/shopify/customers";
import { findOrdersByEmail } from "@/lib/shopify/orders";
import {
	asShopifySnapshot,
	buildContextComparison,
	countEntries,
	followUpLine,
	normalizeCounts,
	shopifyFactLabels,
	unmatchedShopifySnapshot,
	type ShopifyContextSnapshot,
} from "./compare";
import { emptyCustomerContext, type CustomerContextView } from "./view";

export async function loadCustomerContextView(
	email: string,
): Promise<CustomerContextView> {
	const normalized = email.trim().toLowerCase();
	if (!normalized) return emptyCustomerContext();

	const [row] = await db
		.select()
		.from(customerContexts)
		.where(eq(customerContexts.email, normalized))
		.limit(1);

	if (!row || row.emailCount <= 0) return emptyCustomerContext();

	let snapshot = asShopifySnapshot(row.shopifySnapshot);
	if (!snapshot) {
		snapshot = await lookupAndStoreShopifySnapshot(normalized);
	}

	const counts = normalizeCounts(row.countsByType);
	const followUps = await followUpCount(normalized);
	const comparison = row.comparison?.trim()
		? row.comparison.trim()
		: buildContextComparison(counts, snapshot);

	const habits = Array.isArray(row.habits)
		? row.habits.filter((habit): habit is string => typeof habit === "string" && habit.trim().length > 0)
		: [];

	return {
		recorded: true,
		kind: row.kind?.trim() || null,
		portrait: row.summary?.trim() || null,
		comparison,
		habits,
		counts: countEntries(counts).map(({ label, count }) => ({ label, count })),
		followUps: followUpLine(followUps),
		shopify: shopifyBlock(snapshot),
	};
}

function shopifyBlock(
	snapshot: ShopifyContextSnapshot | null,
): CustomerContextView["shopify"] {
	if (!snapshot) return null;
	if (!snapshot.matched) return { matched: false };
	const facts = shopifyFactLabels(snapshot);
	return { matched: true, ...facts };
}

async function followUpCount(email: string): Promise<number> {
	const [row] = await db
		.select({ count: sql<number>`cast(count(*) as int)` })
		.from(customerContextEmails)
		.where(
			and(
				eq(customerContextEmails.customerEmail, email),
				eq(customerContextEmails.followUp, true),
			),
		);
	return Number(row?.count ?? 0) || 0;
}

/**
 * Live Shopify customer plus order history. Saves the snapshot without
 * touching updated_at, so portrait queue order stays put. A failed lookup
 * leaves the row without a snapshot.
 */
export async function lookupAndStoreShopifySnapshot(
	email: string,
): Promise<ShopifyContextSnapshot | null> {
	const snapshot = await buildLiveSnapshot(email);
	if (!snapshot) return null;
	await db
		.update(customerContexts)
		.set({ shopifySnapshot: snapshot })
		.where(eq(customerContexts.email, email));
	return snapshot;
}

async function buildLiveSnapshot(
	email: string,
): Promise<ShopifyContextSnapshot | null> {
	try {
		if (!(await isShopifyConnected())) return null;
		const customer = await findCustomerByEmail(email);
		if (!customer) return unmatchedShopifySnapshot();

		let recentOrders: ShopifyContextSnapshot["recentOrders"] = [];
		try {
			const orders = await findOrdersByEmail(email, {
				first: 10,
				detail: "history",
			});
			recentOrders = orders.slice(0, 6).map((order) => ({
				name: order.orderName,
				createdAt: order.shopifyCreatedAt.toISOString(),
			}));
		} catch (error) {
			console.error("Customer context order history lookup failed:", error);
		}

		return {
			matched: true,
			orders: customer.numberOfOrders,
			lifetimeSpend: customer.amountSpent,
			currencyCode: customer.currencyCode,
			rfmGroup: customer.rfmGroup,
			subscriberStatus: customer.productSubscriberStatus,
			recentOrders,
		};
	} catch (error) {
		console.error("Customer context Shopify lookup failed:", error);
		return null;
	}
}
