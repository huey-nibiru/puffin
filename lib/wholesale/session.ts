import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { runWithWorkspace } from "@/lib/workspace";

export async function withWholesaleSession<T>(
	fn: (workspaceId: string) => Promise<T>,
): Promise<T | NextResponse> {
	const session = await auth();
	if (!session?.user || !session.activeWorkspaceId) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}
	return runWithWorkspace(session.activeWorkspaceId, () =>
		fn(session.activeWorkspaceId as string),
	);
}

export function isErrorResponse(
	value: unknown,
): value is NextResponse {
	return value instanceof NextResponse;
}
