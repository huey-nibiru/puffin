import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { emails, orderUpdates, type Email } from "@/db/schema";
import {
	findOrderIdsByNumber,
	getOrderById,
} from "@/lib/shopify/orders";

type DamagedOrderClassification = {
	isSupportRequest: false;
	ignoreReason: "other";
	category: null;
	priority: "normal";
	matchedOrderId: string | null;
	orderMatchConfidence: number | null;
	confidence: number;
	reasoning: string;
	proposedAction: null;
	replyDraft: null;
	itemQuantities: null;
};

/**
 * Shopify Flow subject for carrier / warehouse damage signals.
 * Example: "Action needed: potential damaged order for #13861"
 */
const DAMAGED_ORDER_SUBJECT =
	/action needed:\s*potential damaged order for\s+#?(\d+)/i;

/** Order number from a Shopify Flow damaged-order alert subject, or null. */
export function parseDamagedOrderAlertSubject(
	subject: string | null | undefined,
): string | null {
	if (!subject?.trim()) return null;
	const match = DAMAGED_ORDER_SUBJECT.exec(subject.trim());
	return match?.[1] ?? null;
}

export function isDamagedOrderAlertEmail(email: {
	subject: string | null;
}): boolean {
	return parseDamagedOrderAlertSubject(email.subject) != null;
}

/**
 * Deterministic triage for Shopify Flow "potential damaged order" emails.
 * Records an order-update notification (no ticket) and ignores the email
 * so it stays out of the support inbox.
 */
export async function classifyDamagedOrderAlert(
	email: Email,
): Promise<DamagedOrderClassification | null> {
	const orderNumber = parseDamagedOrderAlertSubject(email.subject);
	if (!orderNumber) return null;

	const orderIds = await findOrderIdsByNumber(orderNumber);
	const order = orderIds[0] ? await getOrderById(orderIds[0]) : null;
	const orderName = order?.orderName ?? `#${orderNumber}`;
	const customerEmail =
		order?.email?.trim().toLowerCase() || null;

	const reasoning = order
		? `Shopify Flow flagged potential damage on ${orderName}. Recorded as an order update.`
		: `Shopify Flow flagged potential damage on ${orderName}, but no Shopify order matched that number.`;

	const [existing] = await db
		.select({ id: orderUpdates.id })
		.from(orderUpdates)
		.where(eq(orderUpdates.emailId, email.id))
		.limit(1);

	if (!existing) {
		// Prefer one open notification per order — refresh it if Flow fires again.
		const openForOrder = order
			? await db
					.select({ id: orderUpdates.id })
					.from(orderUpdates)
					.where(
						and(
							eq(orderUpdates.orderId, order.shopifyOrderId),
							eq(orderUpdates.type, "potential_damage"),
							inArray(orderUpdates.status, ["new"]),
						),
					)
					.limit(1)
			: [];

		if (openForOrder[0]) {
			await db
				.update(orderUpdates)
				.set({
					emailId: email.id,
					summary: `Potential damaged order ${orderName}`,
					customerEmail,
					customerName: null,
					createdAt: email.receivedAt,
					updatedAt: email.receivedAt,
				})
				.where(eq(orderUpdates.id, openForOrder[0].id));
		} else {
			await db.insert(orderUpdates).values({
				type: "potential_damage",
				status: "new",
				orderId: order?.shopifyOrderId ?? null,
				orderName,
				customerEmail,
				customerName: null,
				summary: `Potential damaged order ${orderName}`,
				emailId: email.id,
				createdAt: email.receivedAt,
				updatedAt: email.receivedAt,
			});
		}
	}

	await db
		.update(emails)
		.set({
			classificationStatus: "ignored",
			ignoreReason: "other",
			aiClassificationReasoning: reasoning,
			aiClassificationConfidence: "1.000",
			candidateOrderId: order?.shopifyOrderId ?? null,
			orderMatchConfidence: order ? "1.000" : null,
			updatedAt: new Date(),
		})
		.where(eq(emails.id, email.id));

	return {
		isSupportRequest: false,
		ignoreReason: "other",
		category: null,
		priority: "normal",
		matchedOrderId: order?.shopifyOrderId ?? null,
		orderMatchConfidence: order ? 1 : null,
		confidence: 1,
		reasoning,
		proposedAction: null,
		replyDraft: null,
		itemQuantities: null,
	};
}
