/**
 * Phase 6: Portal Authentication API
 * 
 * POST /api/portal/auth - Request magic link
 * GET /api/portal/auth?token=xxx - Verify token and create session
 */

import { NextRequest, NextResponse } from "next/server";
import { createPortalSession, verifyPortalToken } from "@/lib/portal/auth";
import { signWorkspace, type SignedWorkspace } from "@/lib/shop-session";
import { cookies } from "next/headers";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";

/**
 * Request a magic link
 */
export async function POST(request: NextRequest) {
	try {
		const body = await request.json();
		const { email, orderNumber } = body;

		if (!email || !orderNumber) {
			return NextResponse.json(
				{ error: "Email and order number are required" },
				{ status: 400 },
			);
		}

		const result = await createPortalSession({ email, orderNumber });

		if (!result.success) {
			return NextResponse.json(
				{ error: result.error },
				{ status: 400 },
			);
		}

		// In production, you'd send an email with the magic link
		// For now, return the token for testing
		const magicLink = `${request.nextUrl.origin}/portal/auth?token=${result.token}`;

		return NextResponse.json({
			success: true,
			message: "Magic link created",
			// TODO: Remove token from response in production
			token: result.token,
			magicLink,
		});
	} catch (error) {
		console.error("Portal auth error:", error);
		return NextResponse.json(
			{ error: "Failed to create session" },
			{ status: 500 },
		);
	}
}

/**
 * Verify magic link token
 */
export async function GET(request: NextRequest) {
	try {
		const token = request.nextUrl.searchParams.get("token");

		if (!token) {
			return NextResponse.json(
				{ error: "Token is required" },
				{ status: 400 },
			);
		}

		const session = await verifyPortalToken(token);

		if (!session) {
			return NextResponse.json(
				{ error: "Invalid or expired token" },
				{ status: 401 },
			);
		}

		// Get workspace for this session
		// Portal sessions are workspace-scoped, so we need to find the workspace
		const [workspace] = await db
			.select()
			.from(workspaces)
			.where(eq(workspaces.id, session.workspaceId))
			.limit(1);

		if (!workspace) {
			return NextResponse.json(
				{ error: "Workspace not found" },
				{ status: 404 },
			);
		}

		// Create a signed workspace token for the customer
		const signedSession: SignedWorkspace = {
			workspaceId: session.workspaceId,
			userId: session.id, // Use session ID as user ID for portal
			email: session.customerEmail,
			name: null,
			role: "agent", // Portal users get minimal permissions
			shop: workspace.shopifyShopDomain,
			exp: Math.floor(session.expiresAt.getTime() / 1000),
		};

		const signedToken = signWorkspace(signedSession);

		// Set cookie
		const jar = await cookies();
		jar.set("puffin_portal", signedToken, {
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "lax",
			expires: session.expiresAt,
		});

		return NextResponse.json({
			success: true,
			session: {
				email: session.customerEmail,
				orderId: session.orderId,
				orderNumber: session.orderNumber,
				expiresAt: session.expiresAt,
			},
		});
	} catch (error) {
		console.error("Portal token verification error:", error);
		return NextResponse.json(
			{ error: "Failed to verify token" },
			{ status: 500 },
		);
	}
}
