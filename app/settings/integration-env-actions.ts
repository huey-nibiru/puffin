"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { users } from "@/db/schema";
import { auth } from "@/lib/auth";
import { clearGmailClient } from "@/lib/gmail/client";
import {
	INTEGRATION_ENV_FIELDS,
	deleteIntegrationEnv,
	isIntegrationEnvKey,
	upsertIntegrationEnv,
} from "@/lib/integration-env";

export type IntegrationEnvState = {
	error?: string;
	success?: string;
	nonce?: number;
};

async function requireAdminId(): Promise<string> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	const [user] = await db
		.select({ id: users.id, role: users.role })
		.from(users)
		.where(eq(users.id, session.user.id))
		.limit(1);
	if (!user || user.role !== "admin") {
		throw new Error("Unauthorized");
	}
	return user.id;
}

function revalidateIntegrationSurfaces() {
	revalidatePath("/settings", "layout");
	revalidatePath("/integrations");
	revalidatePath("/main");
}

export async function saveIntegrationEnv(
	_prev: IntegrationEnvState,
	formData: FormData,
): Promise<IntegrationEnvState> {
	let adminId: string;
	try {
		adminId = await requireAdminId();
	} catch {
		return { error: "Only admins can change environment variables." };
	}

	const name = String(formData.get("name") ?? "")
		.trim()
		.toUpperCase();
	const value = String(formData.get("value") ?? "").trim();
	if (!name || !value) {
		return { error: "Enter a name and a value." };
	}
	if (name === "GOOGLE_GMAIL_REFRESH_TOKEN") {
		return { error: "Reconnect Gmail from Integrations." };
	}
	if (!isIntegrationEnvKey(name)) {
		const allowed = INTEGRATION_ENV_FIELDS.map((field) => field.key).join(", ");
		return { error: `Use one of ${allowed}.` };
	}
	if (value.length > 4000) {
		return { error: `${name} is too long.` };
	}

	await upsertIntegrationEnv(name, value, adminId);
	revalidateIntegrationSurfaces();
	return { success: `Saved ${name}.`, nonce: Date.now() };
}

export async function removeIntegrationEnv(formData: FormData): Promise<void> {
	try {
		await requireAdminId();
	} catch {
		return;
	}
	const key = String(formData.get("key") ?? "").trim();
	await deleteIntegrationEnv(key);
	if (key === "GOOGLE_GMAIL_REFRESH_TOKEN") clearGmailClient();
	revalidateIntegrationSurfaces();
}
