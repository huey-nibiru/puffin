"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships } from "@/db/schema";
import { auth } from "@/lib/auth";
import { issueWorkspaceCookie } from "@/lib/workspace";
import { shopCookieName } from "@/lib/shop-session";

export async function switchWorkspace(workspaceId: string): Promise<void> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) return;
	const [membership] = await db
		.select({ role: memberships.role })
		.from(memberships)
		.where(
			and(
				eq(memberships.workspaceId, workspaceId),
				eq(memberships.userId, session.user.id),
				eq(memberships.status, "active"),
			),
		)
		.limit(1);
	if (!membership) return;
	const jar = await cookies();
	jar.delete(shopCookieName());
	await issueWorkspaceCookie({
		workspaceId,
		userId: session.user.id,
		email: session.user.email ?? "",
		name: session.user.name ?? null,
		role: membership.role,
	});
	revalidatePath("/", "layout");
}
