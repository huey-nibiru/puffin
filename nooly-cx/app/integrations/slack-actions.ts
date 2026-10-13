"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { users } from "@/db/schema";
import { auth } from "@/lib/auth";

export async function disconnectSlack(): Promise<void> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}

	await db
		.update(users)
		.set({
			slackUserId: null,
			slackTeamId: null,
			slackAccessToken: null,
			updatedAt: new Date(),
		})
		.where(eq(users.id, session.user.id));

	revalidatePath("/integrations");
}
