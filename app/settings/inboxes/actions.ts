"use server";

import { revalidatePath, refresh } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { disconnectGmailInbox } from "../inbox-actions";
import { createInbox, deleteInbox, inboxRemovalPlan } from "@/lib/inboxes/service";

async function deskAccount() {
	const session = await auth();
	if (!session?.user?.id || !session.activeWorkspaceId) return null;
	return { accountId: session.activeWorkspaceId, userId: session.user.id };
}

export async function createInboxAction() {
	const account = await deskAccount();
	if (!account) return;
	const id = await createInbox(account.accountId, account.userId);
	redirect(`/settings/inboxes/${id}`);
}

export async function deleteInboxAction(
	inboxId: string,
	formData: FormData,
): Promise<{ ok: boolean; error?: string }> {
	const account = await deskAccount();
	if (!account) return { ok: false, error: "Sign in again." };
	if (String(formData.get("confirmation") ?? "") !== "DELETE") {
		return { ok: false, error: "Type DELETE to confirm." };
	}
	const plan = await inboxRemovalPlan(account.accountId, inboxId);
	if (!plan.exists) return { ok: false, error: "That inbox is already gone." };
	if (plan.removeMailbox) await disconnectGmailInbox();
	await deleteInbox(account.accountId, inboxId, plan.removeMailbox);
	revalidatePath("/settings", "layout");
	revalidatePath("/settings/inboxes");
	revalidatePath("/main");
	revalidatePath("/home");
	revalidatePath("/metrics/dashboard");
	revalidatePath("/integrations");
	refresh();
	return { ok: true };
}
