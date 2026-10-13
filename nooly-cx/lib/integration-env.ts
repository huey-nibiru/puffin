import { cache } from "react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationEnv } from "@/db/schema";

export type IntegrationEnvField = {
	group: "Slack" | "Recharge";
	key: string;
	label: string;
	hint: string;
};

/** Tokens the Integrations page reads. Settings values override the server environment. */
export const INTEGRATION_ENV_FIELDS: IntegrationEnvField[] = [
	{
		group: "Slack",
		key: "SLACK_BOT_TOKEN",
		label: "Bot token",
		hint: "xoxb-… Posts and lists channels for the workspace.",
	},
	{
		group: "Recharge",
		key: "RECHARGE_API_KEY",
		label: "API key",
		hint: "Looks up and changes subscriptions.",
	},
	{
		group: "Recharge",
		key: "RECHARGE_API_TOKEN",
		label: "API token",
		hint: "Optional alias used when the API key is empty.",
	},
	{
		group: "Recharge",
		key: "RECHARGE_API_SECRET",
		label: "API secret",
		hint: "Optional Recharge secret stored with the other credentials.",
	},
];

const FIELD_KEYS = new Set(INTEGRATION_ENV_FIELDS.map((field) => field.key));

export function isIntegrationEnvKey(value: string): boolean {
	return FIELD_KEYS.has(value);
}

const loadStored = cache(async (): Promise<Map<string, string>> => {
	const rows = await db
		.select({ key: integrationEnv.key, value: integrationEnv.value })
		.from(integrationEnv);
	return new Map(rows.map((row) => [row.key, row.value]));
});

/** Settings value wins. Otherwise the server environment. */
export async function integrationEnvValue(key: string): Promise<string | null> {
	const stored = (await loadStored()).get(key)?.trim();
	if (stored) return stored;
	const fromEnv = process.env[key]?.trim();
	return fromEnv || null;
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
		integration:
			INTEGRATION_ENV_FIELDS.find((field) => field.key === row.key)?.group ??
			"—",
		updatedAt: row.updatedAt.toISOString(),
	}));
}

export async function upsertIntegrationEnv(
	key: string,
	value: string,
	userId: string,
): Promise<void> {
	if (!isIntegrationEnvKey(key)) return;
	const now = new Date();
	await db
		.insert(integrationEnv)
		.values({ key, value, updatedBy: userId, updatedAt: now })
		.onConflictDoUpdate({
			target: integrationEnv.key,
			set: { value, updatedBy: userId, updatedAt: now },
		});
}

export async function deleteIntegrationEnv(key: string): Promise<void> {
	if (!isIntegrationEnvKey(key)) return;
	await db.delete(integrationEnv).where(eq(integrationEnv.key, key));
}
