/**
 * Phase 6: Portal Orders API
 * 
 * GET /api/portal/orders - Get orders for authenticated customer
 * GET /api/portal/orders/[orderId] - Get specific order details
 */

import { NextRequest, NextResponse } from "next/server";
import { verifyPortalToken } from "@/lib/portal/auth";
import { getOrderById } from "@/lib/shopify/orders";
import { checkOrderEligibility } from "@/lib/portal/self-serve";
import { cookies } from "next/headers";
import { readSignedWorkspace } from "@/lib/shop-session";

/**
 * Get authenticated portal session from cookie
 */
async function getPortalSession(request: NextRequest) {
	const jar = await cookies();
	const token = jar.get("puffin_portal")?.value;

	if (!token) {
		return null;
	}

	const signed = readSignedWorkspace(token);
	if (!signed) {
		return null;
	}

	// The userId in the signed token is actually the portal session ID
	return { sessionId: signed.userId, email: signed.email };
}

/**
 * GET /api/portal/orders
 */
export async function GET(request: NextRequest) {
	try {
		const session = await getPortalSession(request);

		if (!session) {
			return NextResponse.json(
				{ error: "Not authenticated" },
				{ status: 401 },
			);
		}

		// Get order ID from query param if provided
		const orderId = request.nextUrl.searchParams.get("orderId");

		if (!orderId) {
			return NextResponse.json(
				{ error: "Order ID is required" },
				{ status: 400 },
			);
		}

		// Get order from Shopify
		const order = await getOrderById(orderId).catch(() => null);

		if (!order) {
			return NextResponse.json(
				{ error: "Order not found" },
				{ status: 404 },
			);
		}

		// Verify order belongs to this customer
		if (order.email?.toLowerCase() !== session.email) {
			return NextResponse.json(
				{ error: "Unauthorized" },
				{ status: 403 },
			);
		}

		// Check eligibility for self-serve actions
		const eligibility = await checkOrderEligibility(orderId);

		return NextResponse.json({
			order: {
				id: order.shopifyOrderId,
				name: order.orderName,
				email: order.email,
				createdAt: order.shopifyCreatedAt,
				totalPrice: order.total,
				subtotalPrice: order.currentTotal,
				shippingAddress: order.shippingAddress,
				lineItems: order.lineItems,
				fulfillmentStatus: order.fulfillmentStatus,
				displayFulfillmentStatus: order.displayFulfillmentStatus,
				financialStatus: order.financialStatus,
				cancelledAt: order.cancelledAt,
			},
			eligibility,
		});
	} catch (error) {
		console.error("Portal orders error:", error);
		return NextResponse.json(
			{ error: "Failed to fetch order" },
			{ status: 500 },
		);
	}
}
