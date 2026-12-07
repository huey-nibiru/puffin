/**
 * Phase 6: Returns Management
 * 
 * Customer-initiated returns with agent review and refund processing
 */

import { db } from "@/db";
import { returns, returnItems, type Return, type PortalSession } from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";

export type ReturnReason =
	| "wrong_item"
	| "defective"
	| "not_as_described"
	| "changed_mind"
	| "size_fit"
	| "other";

export type ReturnStatus =
	| "pending"
	| "approved"
	| "rejected"
	| "received"
	| "refunded"
	| "cancelled";

export type CreateReturnRequest = {
	orderId: string;
	orderName: string;
	items: Array<{
		lineItemId: string;
		variantId: string;
		productTitle: string;
		variantTitle?: string;
		quantity: number;
		price: number;
		notes?: string;
	}>;
	reason: ReturnReason;
	reasonNote?: string;
};

export type CreateReturnResult = {
	success: boolean;
	returnId?: string;
	returnNumber?: string;
	message: string;
	error?: string;
};

/**
 * Generate a unique return number
 */
function generateReturnNumber(): string {
	const timestamp = Date.now().toString(36).toUpperCase();
	const random = Math.random().toString(36).substring(2, 6).toUpperCase();
	return `RET-${timestamp}${random}`;
}

/**
 * Create a return request from customer portal
 */
export async function createReturn(
	session: PortalSession,
	request: CreateReturnRequest,
): Promise<CreateReturnResult> {
	const { orderId, orderName, items, reason, reasonNote } = request;

	// Verify order belongs to session
	if (session.orderId !== orderId) {
		return {
			success: false,
			message: "Order doesn't match your session",
			error: "unauthorized",
		};
	}

	// Validate items
	if (!items || items.length === 0) {
		return {
			success: false,
			message: "Please select at least one item to return",
			error: "no_items",
		};
	}

	// Calculate refund amount
	const refundAmount = items.reduce(
		(sum, item) => sum + item.quantity * item.price,
		0,
	);

	// Generate return number
	const returnNumber = generateReturnNumber();

	try {
		// Create return record
		const [returnRecord] = await db
			.insert(returns)
			.values({
				returnNumber,
				customerEmail: session.customerEmail,
				orderId,
				orderName,
				status: "pending",
				reason,
				reasonNote,
				refundAmount: refundAmount.toFixed(2),
				portalSessionId: session.id,
			})
			.returning();

		// Create return items
		await db.insert(returnItems).values(
			items.map((item) => ({
				returnId: returnRecord.id,
				lineItemId: item.lineItemId,
				variantId: item.variantId,
				productTitle: item.productTitle,
				variantTitle: item.variantTitle ?? null,
				quantity: item.quantity,
				price: item.price.toFixed(2),
				notes: item.notes ?? null,
			})),
		);

		return {
			success: true,
			returnId: returnRecord.id,
			returnNumber: returnRecord.returnNumber,
			message: "Return request submitted successfully",
		};
	} catch (error) {
		console.error("Failed to create return:", error);
		return {
			success: false,
			message: "Failed to create return request",
			error: String(error),
		};
	}
}

/**
 * Get returns for a customer
 */
export async function getCustomerReturns(
	email: string,
): Promise<Return[]> {
	const customerReturns = await db
		.select()
		.from(returns)
		.where(eq(returns.customerEmail, email.toLowerCase()))
		.orderBy(desc(returns.createdAt));

	return customerReturns;
}

/**
 * Get return by ID with items
 */
export async function getReturnWithItems(returnId: string) {
	const [returnRecord] = await db
		.select()
		.from(returns)
		.where(eq(returns.id, returnId))
		.limit(1);

	if (!returnRecord) {
		return null;
	}

	const items = await db
		.select()
		.from(returnItems)
		.where(eq(returnItems.returnId, returnId));

	return {
		...returnRecord,
		items,
	};
}

/**
 * Get return by number
 */
export async function getReturnByNumber(returnNumber: string) {
	const [returnRecord] = await db
		.select()
		.from(returns)
		.where(eq(returns.returnNumber, returnNumber))
		.limit(1);

	return returnRecord ?? null;
}

/**
 * Get pending returns for agent review
 */
export async function getPendingReturns(): Promise<Return[]> {
	const pendingReturns = await db
		.select()
		.from(returns)
		.where(eq(returns.status, "pending"))
		.orderBy(desc(returns.createdAt));

	return pendingReturns;
}

/**
 * Approve a return (agent action)
 */
export async function approveReturn(
	returnId: string,
	reviewedBy: string,
	reviewNotes?: string,
): Promise<{ success: boolean; message: string }> {
	try {
		await db
			.update(returns)
			.set({
				status: "approved",
				reviewedBy,
				reviewedAt: new Date(),
				reviewNotes,
				approvedAt: new Date(),
				updatedAt: new Date(),
			})
			.where(eq(returns.id, returnId));

		return {
			success: true,
			message: "Return approved",
		};
	} catch (error) {
		return {
			success: false,
			message: "Failed to approve return",
		};
	}
}

/**
 * Reject a return (agent action)
 */
export async function rejectReturn(
	returnId: string,
	reviewedBy: string,
	reviewNotes: string,
): Promise<{ success: boolean; message: string }> {
	try {
		await db
			.update(returns)
			.set({
				status: "rejected",
				reviewedBy,
				reviewedAt: new Date(),
				reviewNotes,
				updatedAt: new Date(),
			})
			.where(eq(returns.id, returnId));

		return {
			success: true,
			message: "Return rejected",
		};
	} catch (error) {
		return {
			success: false,
			message: "Failed to reject return",
		};
	}
}

/**
 * Mark return as received (agent action)
 */
export async function markReturnReceived(
	returnId: string,
	trackingNumber?: string,
	carrier?: string,
): Promise<{ success: boolean; message: string }> {
	try {
		await db
			.update(returns)
			.set({
				status: "received",
				returnTrackingNumber: trackingNumber ?? null,
				returnCarrier: carrier ?? null,
				receivedAt: new Date(),
				updatedAt: new Date(),
			})
			.where(eq(returns.id, returnId));

		return {
			success: true,
			message: "Return marked as received",
		};
	} catch (error) {
		return {
			success: false,
			message: "Failed to mark return as received",
		};
	}
}

/**
 * Process refund for a return (agent action)
 * Links to Phase 2 refund action and limits
 */
export async function processReturnRefund(
	returnId: string,
	actionId: string,
): Promise<{ success: boolean; message: string }> {
	try {
		await db
			.update(returns)
			.set({
				status: "refunded",
				refundActionId: actionId,
				refundedAt: new Date(),
				updatedAt: new Date(),
			})
			.where(eq(returns.id, returnId));

		return {
			success: true,
			message: "Return refunded",
		};
	} catch (error) {
		return {
			success: false,
			message: "Failed to process refund",
		};
	}
}
