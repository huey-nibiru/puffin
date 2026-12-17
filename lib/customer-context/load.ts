import { eq, sql } from "drizzle-orm";
import type { CustomerContextView } from "@/app/ticket-queue/_shared/queue-types";
import { db } from "@/db";
import { customerContextEmails, customerContexts } from "@/db/schema";
import { contextTypeLabel } from "./labels";
import { shopifyEmailComparison } from "./comparison";
import { loadShopifySnapshot } from "./shopify-profile";
import { readShopifySnapshot, type CustomerContextShopifySnapshot } from "./snapshot";

export async function loadCustomerContext(
	rawEmail: string | null | undefined,
): Promise<CustomerContextView | null> {
	const email = rawEmail?.trim().toLowerCase() ?? "";
	if (!email) return null;

	try {
		const [row, followUpRows] = await Promise.all([
			db
				.select()
				.from(customerContexts)
				.where(eq(customerContexts.email, email))
				.limit(1),
			db
				.select({ count: sql<number>`count(*)::int` })
				.from(customerContextEmails)
				.where(
					sql`${customerContextEmails.customerEmail} = ${email} AND ${customerContextEmails.followUp} = true`,
				),
		]);

		const context = row[0];
		if (!context) return null;

		const storedSnapshot = readShopifySnapshot(context.shopifySnapshot);
		const snapshot = await shopifySnapshotFor(email, storedSnapshot);
		const counts = readCounts(context.countsByType);
		const countsByType = Object.entries(counts)
			.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
			.map(([type, count]) => ({
				type,
				label: contextTypeLabel(type),
				count,
			}));
		const followUpCount = followUpRows[0]?.count ?? 0;
		const shopify = snapshot?.found
			? {
					orderCount: snapshot.orderCount,
					lifetimeSpend: snapshot.lifetimeSpend,
					currencyCode: snapshot.currencyCode,
					rfmGroup: snapshot.rfmGroup,
					subscriberStatus: snapshot.subscriberStatus,
				}
			: null;
		const storedComparison = storedSnapshot
			? context.comparison?.trim() || null
			: null;
		return {
			emailCount: context.emailCount,
			countsByType,
			followUpCount,
			kind: context.kind,
			summary: context.summary,
			comparison:
				storedComparison ??
				shopifyEmailComparison({
					emailCount: context.emailCount,
					countsByType,
					followUpCount,
					shopify,
					shopifyChecked: snapshot != null,
				}),
			habits: readHabits(context.habits),
			shopify,
			shopifyChecked: snapshot != null,
			stale: context.stale,
		};
	} catch (error) {
		console.error("[customer-context] load failed:", error);
		return null;
	}
}

async function shopifySnapshotFor(
	email: string,
	stored: CustomerContextShopifySnapshot | null,
): Promise<CustomerContextShopifySnapshot | null> {
	if (stored) return stored;
	try {
		const live = await loadShopifySnapshot(email);
		await db
			.update(customerContexts)
			.set({ shopifySnapshot: live as unknown as Record<string, unknown> })
			.where(eq(customerContexts.email, email));
		return live;
	} catch (error) {
		console.error("[customer-context] Shopify profile lookup failed:", error);
		return null;
	}
}

function readCounts(value: unknown): Record<string, number> {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {};
	const counts: Record<string, number> = {};
	for (const [type, count] of Object.entries(value)) {
		if (typeof count === "number" && Number.isFinite(count) && count > 0) {
			counts[type] = count;
		}
	}
	return counts;
}

function readHabits(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((habit): habit is string => typeof habit === "string" && habit.trim().length > 0);
}
