import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
	opsConfig,
	opsFlavors,
	opsIngredients,
	opsLedger,
	opsPlan,
	opsPos,
	opsSuppliers,
	opsSyncState,
} from "@/db/schema";
import { isShopifyConnected } from "@/lib/shopify/client";
import { currentBrand, currentWorkspaceId } from "@/lib/workspace";
import { defaultConfig } from "./constants";
import { ensureOperationsSchema } from "./ddl";
import { mergeConfig } from "./rules";
import type { OpsActor } from "./session";
import type {
	OpsConfig,
	OpsFlavor,
	OpsIngredient,
	OpsLedger,
	OpsPlan,
	OpsPo,
	OpsState,
	OpsSupplier,
} from "./types";

function workspaceId(): string {
	const id = currentWorkspaceId();
	if (!id) throw new Error("No workspace is active");
	return id;
}

function asRecord<T>(value: unknown): T {
	return (value && typeof value === "object" ? value : {}) as T;
}

function docsToMap<T>(
	rows: Array<{ externalId: string; data: unknown }>,
): Record<string, T> {
	const out: Record<string, T> = {};
	for (const row of rows) out[row.externalId] = asRecord<T>(row.data);
	return out;
}

export async function loadOpsState(me: OpsActor): Promise<OpsState> {
	await ensureOperationsSchema();
	const id = workspaceId();
	const [configRows, planRows, sups, ings, flavors, pos, ledger, syncRows] =
		await Promise.all([
			db.select().from(opsConfig).where(eq(opsConfig.workspaceId, id)).limit(1),
			db.select().from(opsPlan).where(eq(opsPlan.workspaceId, id)).limit(1),
			db.select().from(opsSuppliers),
			db.select().from(opsIngredients),
			db.select().from(opsFlavors),
			db.select().from(opsPos),
			db.select().from(opsLedger),
			db
				.select()
				.from(opsSyncState)
				.where(eq(opsSyncState.workspaceId, id))
				.limit(1),
		]);
	const brand = currentBrand();
	const planData = asRecord<OpsPlan>(planRows[0]?.data);
	return {
		sups: docsToMap<OpsSupplier>(sups),
		ings: docsToMap<OpsIngredient>(ings),
		flavors: docsToMap<OpsFlavor>(flavors),
		cfg: mergeConfig(asRecord<Partial<OpsConfig>>(configRows[0]?.data)),
		plan: { bottles: planData.bottles || {} },
		pos: docsToMap<OpsPo>(pos),
		ledger: docsToMap<OpsLedger>(ledger),
		sync: {
			shopConnected: await isShopifyConnected(),
			shopDomain: brand?.shopifyShopDomain ?? null,
			gmailConnected: Boolean(brand?.gmailConnected),
			gmailMailbox: brand?.gmailMailbox ?? null,
			lastImportedAt: syncRows[0]?.lastImportedAt?.toISOString() ?? null,
		},
		me,
	};
}

export async function saveConfig(cfg: OpsConfig): Promise<OpsConfig> {
	await ensureOperationsSchema();
	const id = workspaceId();
	const data = mergeConfig(cfg);
	await db
		.insert(opsConfig)
		.values({ workspaceId: id, data, updatedAt: new Date() })
		.onConflictDoUpdate({
			target: opsConfig.workspaceId,
			set: { data, updatedAt: new Date() },
		});
	return data;
}

export async function savePlan(plan: OpsPlan): Promise<OpsPlan> {
	await ensureOperationsSchema();
	const id = workspaceId();
	const data = { bottles: plan.bottles || {} };
	await db
		.insert(opsPlan)
		.values({ workspaceId: id, data, updatedAt: new Date() })
		.onConflictDoUpdate({
			target: opsPlan.workspaceId,
			set: { data, updatedAt: new Date() },
		});
	return data;
}

async function saveDocs(
	table:
		| typeof opsSuppliers
		| typeof opsIngredients
		| typeof opsFlavors
		| typeof opsPos
		| typeof opsLedger,
	docs: Record<string, object>,
): Promise<void> {
	await ensureOperationsSchema();
	const id = workspaceId();
	const rows = Object.entries(docs).map(([externalId, data]) => ({
		workspaceId: id,
		externalId,
		data: data as Record<string, unknown>,
		updatedAt: new Date(),
	}));
	const chunk = 80;
	for (let index = 0; index < rows.length; index += chunk) {
		const slice = rows.slice(index, index + chunk);
		if (!slice.length) continue;
		await db
			.insert(table)
			.values(slice)
			.onConflictDoUpdate({
				target: [table.workspaceId, table.externalId],
				set: {
					data: sql`excluded.data`,
					updatedAt: new Date(),
				},
			});
	}
}

async function upsertDoc(
	table:
		| typeof opsSuppliers
		| typeof opsIngredients
		| typeof opsFlavors
		| typeof opsPos
		| typeof opsLedger,
	externalId: string,
	data: Record<string, unknown>,
): Promise<void> {
	await ensureOperationsSchema();
	const id = workspaceId();
	await db
		.insert(table)
		.values({
			workspaceId: id,
			externalId,
			data,
			updatedAt: new Date(),
		})
		.onConflictDoUpdate({
			target: [table.workspaceId, table.externalId],
			set: { data, updatedAt: new Date() },
		});
}

async function deleteDoc(
	table:
		| typeof opsSuppliers
		| typeof opsIngredients
		| typeof opsFlavors
		| typeof opsPos
		| typeof opsLedger,
	externalId: string,
): Promise<void> {
	await ensureOperationsSchema();
	await db
		.delete(table)
		.where(
			and(eq(table.workspaceId, workspaceId()), eq(table.externalId, externalId)),
		);
}

export async function saveSuppliers(docs: Record<string, OpsSupplier>) {
	await saveDocs(opsSuppliers, docs);
}

export async function saveIngredients(docs: Record<string, OpsIngredient>) {
	await saveDocs(opsIngredients, docs);
}

export async function saveFlavors(docs: Record<string, OpsFlavor>) {
	await saveDocs(opsFlavors, docs);
}

export async function saveSupplier(id: string, data: OpsSupplier) {
	await upsertDoc(opsSuppliers, id, data as unknown as Record<string, unknown>);
}

export async function deleteSupplier(id: string) {
	await deleteDoc(opsSuppliers, id);
}

export async function saveIngredient(id: string, data: OpsIngredient) {
	await upsertDoc(opsIngredients, id, data as unknown as Record<string, unknown>);
}

export async function deleteIngredient(id: string) {
	await deleteDoc(opsIngredients, id);
}

export async function saveFlavor(id: string, data: OpsFlavor) {
	await upsertDoc(opsFlavors, id, data as unknown as Record<string, unknown>);
}

export async function deleteFlavor(id: string) {
	await deleteDoc(opsFlavors, id);
	const statePlan = await db
		.select()
		.from(opsPlan)
		.where(eq(opsPlan.workspaceId, workspaceId()))
		.limit(1);
	const plan = asRecord<OpsPlan>(statePlan[0]?.data);
	if (plan.bottles?.[id] != null) {
		const bottles = { ...plan.bottles };
		delete bottles[id];
		await savePlan({ bottles });
	}
}

export async function savePo(id: string, data: OpsPo) {
	await upsertDoc(opsPos, id, data as unknown as Record<string, unknown>);
}

export async function getPo(id: string): Promise<OpsPo | null> {
	await ensureOperationsSchema();
	const [row] = await db
		.select()
		.from(opsPos)
		.where(
			and(eq(opsPos.workspaceId, workspaceId()), eq(opsPos.externalId, id)),
		)
		.limit(1);
	return row ? asRecord<OpsPo>(row.data) : null;
}

export async function saveLedger(id: string, data: OpsLedger) {
	await upsertDoc(opsLedger, id, data as unknown as Record<string, unknown>);
}

export async function markImported(): Promise<void> {
	await ensureOperationsSchema();
	const id = workspaceId();
	await db
		.insert(opsSyncState)
		.values({
			workspaceId: id,
			lastImportedAt: new Date(),
			updatedAt: new Date(),
		})
		.onConflictDoUpdate({
			target: opsSyncState.workspaceId,
			set: { lastImportedAt: new Date(), updatedAt: new Date() },
		});
}

export async function ensureDefaultConfig(): Promise<void> {
	await ensureOperationsSchema();
	const id = workspaceId();
	const [row] = await db
		.select()
		.from(opsConfig)
		.where(eq(opsConfig.workspaceId, id))
		.limit(1);
	if (!row) await saveConfig(defaultConfig());
}
