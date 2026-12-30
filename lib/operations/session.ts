import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { runWithBoundWorkspace } from "@/lib/workspace";
import type { OpsState } from "./types";

export type OpsActor = OpsState["me"];

export async function withOperationsSession<T>(
	fn: (workspaceId: string, me: OpsActor) => Promise<T>,
): Promise<T | NextResponse> {
	const session = await auth();
	if (!session?.user || !session.activeWorkspaceId) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}
	const me: OpsActor = {
		id: session.user.id || "",
		name: session.user.name || session.user.email || "Signed in",
		email: String(session.user.email || "")
			.trim()
			.toLowerCase(),
	};
	return runWithBoundWorkspace(session.activeWorkspaceId, session.user.id, () =>
		fn(session.activeWorkspaceId as string, me),
	);
}

export function isErrorResponse(value: unknown): value is NextResponse {
	return value instanceof NextResponse;
}
