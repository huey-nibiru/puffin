import { cache } from "react";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationEnv } from "@/db/schema";
import { currentWorkspaceId } from "@/lib/workspace";
import {
	integrationEnvField,
	isIntegrationEnvKey,
} from "@/lib/integration-env-fields";

export {
	INTEGRATION_ENV_FIELDS,
	integrationEnvField,
	isIntegrationEnvKey,
	shopifyHandleAccessTokenKey,
} from "@/lib/integration-env-fields";
export type {
	IntegrationEnvField,
	IntegrationEnvGroup,
} from "@/lib/integration-env-fields";

const loadStored = cache(async (): Promise<Map<string, string>> => {
	const rows = await db
		.select({ key: integrationEnv.key, value: integrationEnv.value })
		.from(integrationEnv);
	return new Map(rows.map((row) => [row.key, row.value]));
});

/** A value saved for this workspace. Platform env is not shared across stores. */
export async function integrationEnvValue(key: string): Promise<string | null> {
	const stored = (await loadStored()).get(key)?.trim();
	return stored || null;
}

export type IntegrationEnvPresence = {
	/** Non-empty value saved in integration_env. */
	stored: boolean;
	/** Non-empty value in the server environment. */
	fromEnv: boolean;
	configured: boolean;
};

/** Which credentials exist, without returning the secret values. */
export async function integrationEnvPresence(
	keys: readonly string[],
): Promise<Record<string, IntegrationEnvPresence>> {
	const stored = await loadStored();
	const presence: Record<string, IntegrationEnvPresence> = {};
	for (const key of keys) {
		const fromDb = Boolean(stored.get(key)?.trim());
		presence[key] = {
			stored: fromDb,
			fromEnv: false,
			configured: fromDb,
		};
	}
	return presence;
}

export type SavedIntegrationEnv = {
	key: string;
	integration: string;
	updatedAt: string;
};

export async function listSavedIntegrationEnv(): Promise<SavedIntegrationEnv[]> {
	const rows = await db
		.select({
			key: integrationEnv.key,
			updatedAt: integrationEnv.updatedAt,
		})
		.from(integrationEnv)
		.orderBy(asc(integrationEnv.key));
	return rows.map((row) => ({
		key: row.key,
		integration: integrationEnvField(row.key)?.group ?? "—",
		updatedAt: row.updatedAt.toISOString(),
	}));
}

export async function upsertIntegrationEnv(
	key: string,
	value: string,
	userId: string,
): Promise<void> {
	const workspaceId = currentWorkspaceId();
	if (!isIntegrationEnvKey(key) || !workspaceId) return;
	const now = new Date();
	await db
		.insert(integrationEnv)
		.values({ workspaceId, key, value, updatedBy: userId, updatedAt: now })
		.onConflictDoUpdate({
			target: [integrationEnv.workspaceId, integrationEnv.key],
			set: { value, updatedBy: userId, updatedAt: now },
		});
}

export async function deleteIntegrationEnv(key: string): Promise<void> {
	const workspaceId = currentWorkspaceId();
	if (!isIntegrationEnvKey(key) || !workspaceId) return;
	await db
		.delete(integrationEnv)
		.where(
			and(
				eq(integrationEnv.workspaceId, workspaceId),
				eq(integrationEnv.key, key),
			),
		);
}
