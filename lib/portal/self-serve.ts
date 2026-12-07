/**
 * Phase 6: Self-Serve Order Management
 * 
 * Customers can modify orders before they ship, subject to policies
 */

import type { PortalSession } from "@/db/schema";

export type SelfServeAction =
	| "change_address"
	| "swap_product"
	| "cancel_order";

export type SelfServeRequest = {
	action: SelfServeAction;
	orderId: string;
	payload: Record<string, unknown>;
};

export type SelfServeResult = {
	success: boolean;
	message: string;
	requiresApproval?: boolean;
	ticketId?: string;
	error?: string;
};

export type OrderEligibility = {
	eligible: boolean;
	reason?: string;
	canChangeAddress: boolean;
	canSwapProducts: boolean;
	canCancel: boolean;
};

/**
 * Check if an order is eligible for self-serve actions
 */
export async function checkOrderEligibility(
	orderId: string,
): Promise<OrderEligibility> {
	const { getOrderById } = await import("@/lib/shopify/orders");

	const order = await getOrderById(orderId).catch(() => null);

	if (!order) {
		return {
			eligible: false,
			reason: "Order not found",
			canChangeAddress: false,
			canSwapProducts: false,
			canCancel: false,
		};
	}

	// Check fulfillment status from order
	const hasShipped = order.displayFulfillmentStatus === "FULFILLED" || 
		order.displayFulfillmentStatus === "PARTIALLY_FULFILLED";

	if (hasShipped) {
		return {
			eligible: false,
			reason: "Order has already shipped",
			canChangeAddress: false,
			canSwapProducts: false,
			canCancel: false,
		};
	}

	// Check if cancelled
	if (order.cancelledAt) {
		return {
			eligible: false,
			reason: "Order is already cancelled",
			canChangeAddress: false,
			canSwapProducts: false,
			canCancel: false,
		};
	}

	// All self-serve actions available before shipping
	return {
		eligible: true,
		canChangeAddress: true,
		canSwapProducts: true,
		canCancel: true,
	};
}

/**
 * Execute a self-serve action
 */
export async function executeSelfServeAction(
	session: PortalSession,
	request: SelfServeRequest,
): Promise<SelfServeResult> {
	const { action, orderId, payload } = request;

	// Verify order belongs to this session
	if (session.orderId !== orderId) {
		return {
			success: false,
			message: "Order doesn't match your session",
			error: "unauthorized",
		};
	}

	// Check eligibility
	const eligibility = await checkOrderEligibility(orderId);

	if (!eligibility.eligible) {
		return {
			success: false,
			message: eligibility.reason ?? "Action not available",
			error: "ineligible",
		};
	}

	// Route to specific action handler
	switch (action) {
		case "change_address":
			return executeChangeAddress(session, orderId, payload);
		case "swap_product":
			return executeSwapProduct(session, orderId, payload);
		case "cancel_order":
			return executeCancelOrder(session, orderId, payload);
		default:
			return {
				success: false,
				message: "Unknown action",
				error: "invalid_action",
			};
	}
}

/**
 * Change shipping address
 */
async function executeChangeAddress(
	session: PortalSession,
	orderId: string,
	payload: Record<string, unknown>,
): Promise<SelfServeResult> {
	const { changeShippingAddress } = await import("@/lib/shopify/extended-actions");

	try {
		const result = await changeShippingAddress({
			orderId: orderId,
			newAddress: {
				firstName: String(payload.firstName ?? ""),
				lastName: String(payload.lastName ?? ""),
				address1: String(payload.address1 ?? ""),
				address2: String(payload.address2 ?? ""),
				city: String(payload.city ?? ""),
				provinceCode: String(payload.provinceCode ?? payload.province ?? ""),
				zip: String(payload.zip ?? ""),
				countryCode: String(payload.countryCode ?? payload.country ?? ""),
				phone: String(payload.phone ?? ""),
				company: String(payload.company ?? ""),
			},
		});

		return {
			success: true,
			message: "Shipping address updated successfully",
		};
	} catch (error) {
		return {
			success: false,
			message: "Failed to update address",
			error: String(error),
		};
	}
}

/**
 * Swap product/variant
 */
async function executeSwapProduct(
	session: PortalSession,
	orderId: string,
	payload: Record<string, unknown>,
): Promise<SelfServeResult> {
	// Product swaps require order edit API
	// For now, create a ticket for agent to handle
	const { createFormTicket } = await import("@/lib/create-form-ticket");

		try {
			const result = await createFormTicket({
				customerName: session.customerEmail,
				customerEmail: session.customerEmail,
				category: "general_inquiry",
				message: `Customer requested product swap via portal:\n\nOrder: ${orderId}\nFrom variant: ${payload.oldVariantId}\nTo variant: ${payload.newVariantId}\n\nNote: ${payload.reason ?? "No reason provided"}`,
			});

			if (!result.ok) {
				return {
					success: false,
					message: "Failed to submit swap request",
					error: result.error,
				};
			}

			return {
				success: true,
				message: "Swap request submitted. An agent will review and process it shortly.",
				requiresApproval: true,
				ticketId: result.ticket.id,
			};
	} catch (error) {
		return {
			success: false,
			message: "Failed to submit swap request",
			error: String(error),
		};
	}
}

/**
 * Cancel order
 */
async function executeCancelOrder(
	session: PortalSession,
	orderId: string,
	payload: Record<string, unknown>,
): Promise<SelfServeResult> {
	// Check if cancellation requires approval
	// For now, always allow cancellation (can be configured via Phase 2 settings)
	const needsApproval = false; // Can be made configurable

	if (needsApproval) {
		// Create a ticket for agent approval
		const { createFormTicket } = await import("@/lib/create-form-ticket");

		try {
			const result = await createFormTicket({
				customerName: session.customerEmail,
				customerEmail: session.customerEmail,
				category: "general_inquiry",
				message: `Customer requested order cancellation via portal:\n\nOrder: ${orderId}\nReason: ${payload.reason ?? "No reason provided"}`,
			});

			if (!result.ok) {
				return {
					success: false,
					message: "Failed to submit cancellation request",
					error: result.error,
				};
			}

			return {
				success: true,
				message: "Cancellation request submitted. An agent will review it shortly.",
				requiresApproval: true,
				ticketId: result.ticket.id,
			};
		} catch (error) {
			return {
				success: false,
				message: "Failed to submit cancellation request",
				error: String(error),
			};
		}
	}

	// Execute cancellation directly
	const { cancelShopifyOrder } = await import("@/lib/shopify/resolutions");

	try {
		await cancelShopifyOrder({
			order: { 
				shopifyOrderId: orderId,
				orderName: "",
				email: session.customerEmail,
			} as any, // Type will be inferred correctly from getOrderById
			note: String(payload.reason ?? "Customer requested cancellation via portal"),
		});

		return {
			success: true,
			message: "Order cancelled successfully",
		};
	} catch (error) {
		return {
			success: false,
			message: "Failed to cancel order",
			error: String(error),
		};
	}
}
