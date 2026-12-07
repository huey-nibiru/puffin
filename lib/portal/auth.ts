/**
 * Phase 6: Customer Portal Authentication
 * 
 * Magic link authentication using email + order number
 */

import { db } from "@/db";
import { portalSessions, type PortalSession } from "@/db/schema";
import { eq, and, gt } from "drizzle-orm";

export type PortalAuthRequest = {
	email: string;
	orderNumber: string;
};

export type PortalAuthResult = {
	success: boolean;
	sessionId?: string;
	token?: string;
	expiresAt?: Date;
	error?: string;
};

/**
 * Create a magic link session for customer portal access
 */
export async function createPortalSession(
	request: PortalAuthRequest,
): Promise<PortalAuthResult> {
	const { email, orderNumber } = request;

	// Validate inputs
	if (!email || !orderNumber) {
		return { success: false, error: "Email and order number are required" };
	}

	// Find the order via Shopify (using existing order lookup logic)
	const { findOrderIdsByNumber, getOrderById } = await import("@/lib/shopify/orders");
	const orderIds = await findOrderIdsByNumber(orderNumber.trim()).catch(() => []);
	if (orderIds.length === 0) {
		return {
			success: false,
			error: "Order not found. Please check your order number.",
		};
	}
	const order = await getOrderById(orderIds[0]).catch(() => null);

	if (!order) {
		return {
			success: false,
			error: "Order not found. Please check your order number.",
		};
	}

	// Verify email matches the order
	const orderEmail = order.email?.toLowerCase();
	const customerEmail = email.toLowerCase();

	if (orderEmail !== customerEmail) {
		return {
			success: false,
			error: "Email doesn't match this order.",
		};
	}

	// Create session (expires in 24 hours)
	const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

	// Use the shopifyOrderId from the order
	const [session] = await db
		.insert(portalSessions)
		.values({
			customerEmail: email.toLowerCase(),
			orderNumber: orderNumber.trim(),
			orderId: order.shopifyOrderId,
			expiresAt,
		})
		.returning();

	return {
		success: true,
		sessionId: session.id,
		token: session.token,
		expiresAt: session.expiresAt,
	};
}

/**
 * Verify a portal session token
 */
export async function verifyPortalToken(
	token: string,
): Promise<PortalSession | null> {
	const [session] = await db
		.select()
		.from(portalSessions)
		.where(
			and(
				eq(portalSessions.token, token),
				gt(portalSessions.expiresAt, new Date()),
			),
		)
		.limit(1);

	if (!session) {
		return null;
	}

	// Mark as used if first access
	if (!session.usedAt) {
		await db
			.update(portalSessions)
			.set({
				usedAt: new Date(),
				lastAccessAt: new Date(),
			})
			.where(eq(portalSessions.id, session.id));
	} else {
		// Update last access
		await db
			.update(portalSessions)
			.set({
				lastAccessAt: new Date(),
			})
			.where(eq(portalSessions.id, session.id));
	}

	return session;
}

/**
 * Get session by ID
 */
export async function getPortalSession(
	sessionId: string,
): Promise<PortalSession | null> {
	const [session] = await db
		.select()
		.from(portalSessions)
		.where(eq(portalSessions.id, sessionId))
		.limit(1);

	return session ?? null;
}
