"use server";

import { revalidatePath } from "next/cache";
import { unscopedQuery } from "@/db";
import { auth } from "@/lib/auth";
import { clearGmailClient } from "@/lib/gmail/client";
import { forgetMailboxScan } from "@/lib/gmail/poll-inbox";
import { deleteIntegrationEnv, integrationEnvValue } from "@/lib/integration-env";
import { runWithWorkspace } from "@/lib/workspace";

const GMAIL_REFRESH_TOKEN_KEY = "GOOGLE_GMAIL_REFRESH_TOKEN";

/** Drops the connected mailbox so this store stops reading and sending as it. */
export async function disconnectGmailInbox(): Promise<void> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id || !session.activeWorkspaceId) return;
	const workspaceId = session.activeWorkspaceId;

	await runWithWorkspace(workspaceId, async () => {
		const token = (await integrationEnvValue(GMAIL_REFRESH_TOKEN_KEY))?.trim();
		if (token) {
			await fetch("https://oauth2.googleapis.com/revoke", {
				method: "POST",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams({ token }),
				signal: AbortSignal.timeout(4000),
			}).catch(() => undefined);
		}
		await deleteIntegrationEnv(GMAIL_REFRESH_TOKEN_KEY);
		await unscopedQuery(
			`UPDATE workspaces
			 SET gmail_mailbox = NULL,
			     gmail_connected = false,
			     updated_at = now()
			 WHERE id = $1`,
			[workspaceId],
		);
	});

	clearGmailClient();
	await forgetMailboxScan(workspaceId);
	revalidatePath("/settings", "layout");
	revalidatePath("/integrations");
	revalidatePath("/main");
	revalidatePath("/home");
	revalidatePath("/metrics/dashboard");
}
