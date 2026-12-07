/**
 * Phase 6: Portal Returns API
 * 
 * POST /api/portal/returns - Create a return request
 * GET /api/portal/returns - Get customer's returns
 * GET /api/portal/returns/[id] - Get specific return details
 */

import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/portal/auth";
import { createReturn, getCustomerReturns, getReturnWithItems } from "@/lib/portal/returns";
import { cookies } from "next/headers";
import { readSignedWorkspace } from "@/lib/shop-session";

/**
 * Get authenticated portal session from cookie
 */
async function getAuthenticatedSession(request: NextRequest) {
	const jar = await cookies();
	const token = jar.get("puffin_portal")?.value;

	if (!token) {
		return null;
	}

	const signed = readSignedWorkspace(token);
	if (!signed) {
		return null;
	}

	// Get the actual session
	const session = await getPortalSession(signed.userId);
	return session;
}

/**
 * POST /api/portal/returns - Create return request
 */
export async function POST(request: NextRequest) {
	try {
		const session = await getAuthenticatedSession(request);

		if (!session) {
			return NextResponse.json(
				{ error: "Not authenticated" },
				{ status: 401 },
			);
		}

		const body = await request.json();
		const { orderId, orderName, items, reason, reasonNote } = body;

		if (!orderId || !items || items.length === 0) {
			return NextResponse.json(
				{ error: "Order ID and items are required" },
				{ status: 400 },
			);
		}

		const result = await createReturn(session, {
			orderId,
			orderName,
			items,
			reason,
			reasonNote,
		});

		if (!result.success) {
			return NextResponse.json(
				{ error: result.message },
				{ status: 400 },
			);
		}

		return NextResponse.json(result);
	} catch (error) {
		console.error("Portal return creation error:", error);
		return NextResponse.json(
			{ error: "Failed to create return" },
			{ status: 500 },
		);
	}
}

/**
 * GET /api/portal/returns - Get customer returns
 */
export async function GET(request: NextRequest) {
	try {
		const session = await getAuthenticatedSession(request);

		if (!session) {
			return NextResponse.json(
				{ error: "Not authenticated" },
				{ status: 401 },
			);
		}

		// Check if requesting specific return
		const returnId = request.nextUrl.searchParams.get("returnId");

		if (returnId) {
			const returnData = await getReturnWithItems(returnId);

			if (!returnData) {
				return NextResponse.json(
					{ error: "Return not found" },
					{ status: 404 },
				);
			}

			// Verify return belongs to this customer
			if (returnData.customerEmail !== session.customerEmail) {
				return NextResponse.json(
					{ error: "Unauthorized" },
					{ status: 403 },
				);
			}

			return NextResponse.json({ return: returnData });
		}

		// Get all returns for customer
		const returns = await getCustomerReturns(session.customerEmail);

		return NextResponse.json({ returns });
	} catch (error) {
		console.error("Portal returns fetch error:", error);
		return NextResponse.json(
			{ error: "Failed to fetch returns" },
			{ status: 500 },
		);
	}
}
