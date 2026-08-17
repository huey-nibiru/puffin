import { db } from "@/db";
import { ordersCache, type OrderCache } from "@/db/schema";
import { eq, or, ilike, desc } from "drizzle-orm";

/**
 * Deterministic (non-AI) pass to find plausible order matches for an email,
 * BEFORE we hand anything to Claude. We never want the model inventing an
 * order id — it only ever picks from a short list of real candidates we
 * fetched from orders_cache.
 *
 * Two signals, either of which qualifies an order as a candidate:
 *   1. The order's email matches the sender's email exactly.
 *   2. An order number pattern (#1234, order 1234, etc.) found in the
 *      subject/body matches an order_name in orders_cache.
 */
export async function findCandidateOrders(email: {
	fromEmail: string;
	subject: string | null;
	bodyText: string | null;
}): Promise<OrderCache[]> {
	const orderNumberMatches = extractOrderNumbers(
		`${email.subject ?? ""} ${email.bodyText ?? ""}`,
	);

	const conditions = [eq(ordersCache.email, email.fromEmail.toLowerCase())];

	for (const num of orderNumberMatches) {
		// order_name is typically stored as "#1234" — match loosely on the
		// digits so "1234", "#1234", and "order 1234" all hit.
		conditions.push(ilike(ordersCache.orderName, `%${num}%`));
	}

	const candidates = await db
		.select()
		.from(ordersCache)
		.where(or(...conditions))
		.orderBy(desc(ordersCache.shopifyCreatedAt))
		.limit(5);

	return candidates;
}

function extractOrderNumbers(text: string): string[] {
	// Matches "#1234", "order 1234", "order #1234", or a bare 4-6 digit
	// number — tune this against your actual order numbering scheme.
	const matches = text.match(/#?\b\d{3,6}\b/g) ?? [];
	return [...new Set(matches.map((m) => m.replace("#", "")))];
}
