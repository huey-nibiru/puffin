"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { disconnectGmailInbox } from "../inbox-actions";
import { createInbox, deleteInbox } from "@/lib/inboxes/service";

async function adminAccount() {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id || !session.activeWorkspaceId) return null;
	if (session.role !== "admin") return null;
	return { accountId: session.activeWorkspaceId, userId: session.user.id };
}

export async function createInboxAction() {
	const admin = await adminAccount();
	if (!admin) return;
	const id = await createInbox(admin.accountId, admin.userId);
	redirect(`/settings/inboxes/${id}`);
}

export async function deleteInboxAction(
	inboxId: string,
	formData: FormData,
): Promise<{ ok: boolean }> {
	const admin = await adminAccount();
	if (!admin) return { ok: false };
	if (String(formData.get("confirmation") ?? "") !== "DELETE") return { ok: false };
	const removeMailbox = await deleteInbox(admin.accountId, inboxId);
	if (removeMailbox) await disconnectGmailInbox();
	revalidatePath("/settings", "layout");
	revalidatePath("/settings/inboxes");
	revalidatePath("/main");
	revalidatePath("/home");
	revalidatePath("/integrations");
	return { ok: true };
}
