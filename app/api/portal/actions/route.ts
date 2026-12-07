/**
 * Phase 6: Portal Self-Serve Actions API
 * 
 * POST /api/portal/actions - Execute self-serve action
 */

import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/portal/auth";
import { executeSelfServeAction, type SelfServeAction } from "@/lib/portal/self-serve";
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
 * POST /api/portal/actions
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
		const { action, orderId, payload } = body;

		if (!action || !orderId) {
			return NextResponse.json(
				{ error: "Action and order ID are required" },
				{ status: 400 },
			);
		}

		// Execute the action
		const result = await executeSelfServeAction(session, {
			action: action as SelfServeAction,
			orderId,
			payload: payload ?? {},
		});

		if (!result.success) {
			return NextResponse.json(
				{ error: result.message },
				{ status: 400 },
			);
		}

		return NextResponse.json(result);
	} catch (error) {
		console.error("Portal action error:", error);
		return NextResponse.json(
			{ error: "Failed to execute action" },
			{ status: 500 },
		);
	}
}
