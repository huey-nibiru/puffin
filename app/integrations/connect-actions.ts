"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { clearGmailClient } from "@/lib/gmail/client";
import {
	deleteIntegrationEnv,
	isIntegrationEnvKey,
	upsertIntegrationEnv,
} from "@/lib/integration-env";

export type ConnectResult = { ok: true } | { ok: false; error: string };

function revalidateIntegrationSurfaces() {
	revalidatePath("/integrations");
	revalidatePath("/settings");
	revalidatePath("/main");
}

async function requireUserId(): Promise<string | null> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) return null;
	return session.user.id;
}

export async function saveIntegrationCredential(
	key: string,
	value: string,
): Promise<ConnectResult> {
	const userId = await requireUserId();
	if (!userId) return { ok: false, error: "You don't have access to save this." };

	const name = key.trim();
	const secret = value.trim();
	if (name === "GOOGLE_GMAIL_REFRESH_TOKEN") {
		return { ok: false, error: "Reconnect Gmail from Integrations." };
	}
	if (!isIntegrationEnvKey(name) || name.length > 64) {
		return { ok: false, error: "Unknown credential." };
	}
	if (!secret) return { ok: false, error: "Enter a value." };
	if (secret.length > 4000) return { ok: false, error: "That value is too long." };

	try {
		await upsertIntegrationEnv(name, secret, userId);
	} catch {
		console.error("Failed to save integration credential", name);
		return { ok: false, error: "Couldn't save that credential." };
	}

	revalidateIntegrationSurfaces();
	return { ok: true };
}

export async function removeIntegrationCredential(
	key: string,
): Promise<ConnectResult> {
	const userId = await requireUserId();
	if (!userId) {
		return { ok: false, error: "You don't have access to remove this." };
	}

	const name = key.trim();
	if (!isIntegrationEnvKey(name) || name.length > 64) {
		return { ok: false, error: "Unknown credential." };
	}
	try {
		await deleteIntegrationEnv(name);
		if (name === "GOOGLE_GMAIL_REFRESH_TOKEN") clearGmailClient();
	} catch {
		console.error("Failed to remove integration credential", name);
		return { ok: false, error: "Couldn't remove that credential." };
	}

	revalidateIntegrationSurfaces();
	return { ok: true };
}
