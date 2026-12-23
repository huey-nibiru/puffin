import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
	wholesaleCustomers,
	wholesaleShipments,
	wholesaleSites,
	wholesaleSyncState,
} from "@/db/schema";
import { currentBrand, currentWorkspaceId } from "@/lib/workspace";
import { isShopifyConnected } from "@/lib/shopify/client";
import { ensureWholesaleSchema } from "./ddl";
import { csvCustomerId, emptyCustomer, mergeShopifyFields } from "./rules";
import type {
	Checkin,
	LogEntry,
	Place,
	WholesaleCustomer,
	WholesaleShipment,
	WholesaleSite,
	WholesaleState,
	WholesaleSyncState,
} from "./types";

function num(value: string | number | null | undefined): number | null {
	if (value == null || value === "") return null;
	const n = typeof value === "number" ? value : Number(value);
	return Number.isFinite(n) ? n : null;
}

function asLog(value: unknown): LogEntry[] {
	return Array.isArray(value) ? (value as LogEntry[]) : [];
}

function asCheckins(value: unknown): Checkin[] {
	return Array.isArray(value) ? (value as Checkin[]) : [];
}

function asPlace(value: unknown): Place | null {
	if (!value || typeof value !== "object") return null;
	const row = value as Record<string, unknown>;
	const lat = num(row.lat as string | number | null);
	const lng = num(row.lng as string | number | null);
	if (lat == null || lng == null) return null;
	return {
		name: String(row.name ?? ""),
		lat,
		lng,
		ref: String(row.ref ?? ""),
	};
}

function customerFromRow(
	row: typeof wholesaleCustomers.$inferSelect,
): WholesaleCustomer {
	return {
		id: row.externalId,
		email: row.email,
		name: row.name,
		company: row.company,
		tags: row.tags,
		orders: row.orders,
		orderIds: Array.isArray(row.orderIds) ? row.orderIds : [],
		spent: Number(row.spent) || 0,
		stage: row.stage,
		waitingOn: row.waitingOn,
		owner: row.owner,
		city: row.city,
		area: row.area,
		address: row.address,
		lat: num(row.lat),
		lng: num(row.lng),
		approx: row.approx,
		nextStep: row.nextStep,
		notes: row.notes,
		lastTouch: row.lastTouch,
		firstContact: row.firstContact,
		source: row.source,
		orderedAt: row.orderedAt,
		updatedAt: row.updatedAt.toISOString().slice(0, 10),
		updatedBy: row.updatedBy,
		thread: row.thread,
		log: asLog(row.log),
		verified: row.verified,
		wholesale: row.wholesale,
		wholesaleManual: row.wholesaleManual,
		wholesaleWhy: row.wholesaleWhy,
		shopifyCustomerId: row.shopifyCustomerId,
	};
}

function shipmentFromRow(
	row: typeof wholesaleShipments.$inferSelect,
): WholesaleShipment {
	return {
		id: row.id,
		from: asPlace(row.fromPlace),
		to: asPlace(row.toPlace),
		carrier: row.carrier,
		mode: row.mode,
		ref: row.ref,
		pallets: row.pallets,
		contents: row.contents,
		pickupAt: row.pickupAt ? row.pickupAt.getTime() : null,
		etaAt: row.etaAt ? row.etaAt.getTime() : null,
		deliveredAt: row.deliveredAt ? row.deliveredAt.getTime() : null,
		status: row.status,
		trackUrl: row.trackUrl,
		notes: row.notes,
		checkins: asCheckins(row.checkins),
		updatedBy: row.updatedBy,
		updatedAt: row.updatedAt.getTime(),
	};
}

function siteFromRow(row: typeof wholesaleSites.$inferSelect): WholesaleSite {
	return {
		id: row.id,
		name: row.name,
		short: row.short,
		kind: row.kind,
		contact: row.contact,
		address: row.address,
		lat: num(row.lat),
		lng: num(row.lng),
		approx: row.approx,
		updatedBy: row.updatedBy,
		updatedAt: row.updatedAt.getTime(),
	};
}

function dateOrNull(ms: number | null | undefined): Date | null {
	return ms ? new Date(ms) : null;
}

function numericOrNull(value: number | null | undefined): string | null {
	return value == null || Number.isNaN(value) ? null : String(value);
}

export async function loadWholesaleState(): Promise<WholesaleState> {
	await ensureWholesaleSchema();
	const workspaceId = currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace is active");
	const [customers, shipments, sites, syncRows] = await Promise.all([
		db.select().from(wholesaleCustomers),
		db.select().from(wholesaleShipments),
		db.select().from(wholesaleSites),
		db
			.select()
			.from(wholesaleSyncState)
			.where(eq(wholesaleSyncState.workspaceId, workspaceId))
			.limit(1),
	]);
	const brand = currentBrand();
	const shopConnected = await isShopifyConnected();
	const syncRow = syncRows[0];
	const sync: WholesaleSyncState = {
		lastSyncedAt: syncRow?.lastSyncedAt?.toISOString() ?? null,
		lastError: syncRow?.lastError ?? null,
		status: syncRow?.status ?? "idle",
		shopConnected,
		gmailConnected: Boolean(brand?.gmailConnected),
		gmailMailbox: brand?.gmailMailbox ?? null,
	};
	return {
		customers: customers.map(customerFromRow),
		shipments: shipments.map(shipmentFromRow),
		sites: sites.map(siteFromRow),
		sync,
		me: "team",
	};
}

export async function getCustomerByExternalId(
	externalId: string,
): Promise<WholesaleCustomer | null> {
	await ensureWholesaleSchema();
	const [row] = await db
		.select()
		.from(wholesaleCustomers)
		.where(eq(wholesaleCustomers.externalId, externalId))
		.limit(1);
	return row ? customerFromRow(row) : null;
}

export async function findCustomerByEmail(
	email: string,
): Promise<WholesaleCustomer | null> {
	await ensureWholesaleSchema();
	const [row] = await db
		.select()
		.from(wholesaleCustomers)
		.where(eq(wholesaleCustomers.email, email.toLowerCase()))
		.limit(1);
	return row ? customerFromRow(row) : null;
}

export async function saveCustomer(
	input: WholesaleCustomer,
): Promise<WholesaleCustomer> {
	await ensureWholesaleSchema();
	const workspaceId = currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace is active");
	const externalId =
		input.id ||
		(input.email ? csvCustomerId(input.email) : `c${Date.now()}`);
	const existing = await getCustomerByExternalId(externalId);
	const values = {
		workspaceId,
		externalId,
		shopifyCustomerId: input.shopifyCustomerId,
		email: (input.email || "").toLowerCase(),
		name: input.name || "",
		company: input.company || "",
		tags: input.tags || "",
		orders: input.orders || 0,
		orderIds: input.orderIds || [],
		spent: String(input.spent || 0),
		stage: input.stage || "Outreach sent",
		waitingOn: input.waitingOn || "them",
		owner: input.owner || "",
		city: input.city || "Other",
		area: input.area || "",
		address: input.address || "",
		lat: numericOrNull(input.lat),
		lng: numericOrNull(input.lng),
		approx: input.approx ?? true,
		nextStep: input.nextStep || "",
		notes: input.notes || "",
		lastTouch: input.lastTouch || "",
		firstContact: input.firstContact || "",
		source: input.source || "",
		orderedAt: input.orderedAt || "",
		thread: input.thread || "",
		log: input.log || [],
		verified: input.verified,
		wholesale: input.wholesale,
		wholesaleManual: Boolean(input.wholesaleManual),
		wholesaleWhy: input.wholesaleWhy || "",
		updatedBy: input.updatedBy || "",
		updatedAt: new Date(),
	};
	if (existing?.wholesaleManual) {
		values.wholesale = existing.wholesale;
		values.wholesaleManual = true;
		values.wholesaleWhy = existing.wholesaleWhy;
		if (input.wholesaleManual) {
			values.wholesale = input.wholesale;
			values.wholesaleWhy = input.wholesaleWhy || "Set by hand";
		}
	}
	if (existing) {
		await db
			.update(wholesaleCustomers)
			.set(values)
			.where(
				and(
					eq(wholesaleCustomers.workspaceId, workspaceId),
					eq(wholesaleCustomers.externalId, externalId),
				),
			);
	} else {
		await db.insert(wholesaleCustomers).values(values);
	}
	const saved = await getCustomerByExternalId(externalId);
	if (!saved) throw new Error("Customer save failed");
	return saved;
}

export async function upsertShopifyCustomer(
	incoming: Partial<WholesaleCustomer> & {
		email: string;
		shopifyCustomerId?: string | null;
	},
): Promise<WholesaleCustomer> {
	const email = incoming.email.toLowerCase();
	const existing =
		(email ? await findCustomerByEmail(email) : null) ??
		(incoming.shopifyCustomerId
			? await getCustomerByExternalId(incoming.shopifyCustomerId)
			: null);
	const merged = mergeShopifyFields(existing, { ...incoming, email });
	merged.id =
		existing?.id ||
		(email ? csvCustomerId(email) : incoming.shopifyCustomerId || `c${Date.now()}`);
	if (!existing) {
		merged.stage = incoming.orders && incoming.orders > 0 ? "Ordering" : merged.stage;
		if (merged.stage === "Ordering") {
			merged.orderedAt = merged.orderedAt || "2000-01-01";
		}
		merged.lastTouch = merged.lastTouch || emptyCustomer(email).lastTouch;
		merged.firstContact = merged.firstContact || merged.lastTouch;
		merged.source = merged.source || "Shopify sync";
		merged.city = merged.city || "Other";
	} else if ((incoming.orders ?? 0) > 0 && existing.stage !== "Ordering") {
		// Keep CRM stage for existing wholesale work; Shopify order counts still update.
	}
	return saveCustomer(merged);
}

export async function saveShipment(
	input: WholesaleShipment,
): Promise<WholesaleShipment> {
	await ensureWholesaleSchema();
	const workspaceId = currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace is active");
	const values = {
		workspaceId,
		fromPlace: input.from,
		toPlace: input.to,
		carrier: input.carrier || "",
		mode: input.mode || "LTL",
		ref: input.ref || "",
		pallets: input.pallets || "",
		contents: input.contents || "",
		pickupAt: dateOrNull(input.pickupAt),
		etaAt: dateOrNull(input.etaAt),
		deliveredAt: dateOrNull(input.deliveredAt),
		status: input.status || "Booked",
		trackUrl: input.trackUrl || "",
		notes: input.notes || "",
		checkins: input.checkins || [],
		updatedBy: input.updatedBy || "",
		updatedAt: new Date(),
	};
	if (input.id && /^[0-9a-f-]{36}$/i.test(input.id)) {
		await db
			.update(wholesaleShipments)
			.set(values)
			.where(eq(wholesaleShipments.id, input.id));
		const [row] = await db
			.select()
			.from(wholesaleShipments)
			.where(eq(wholesaleShipments.id, input.id))
			.limit(1);
		if (!row) throw new Error("Shipment save failed");
		return shipmentFromRow(row);
	}
	const [row] = await db.insert(wholesaleShipments).values(values).returning();
	return shipmentFromRow(row);
}

export async function saveSite(input: WholesaleSite): Promise<WholesaleSite> {
	await ensureWholesaleSchema();
	const workspaceId = currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace is active");
	const values = {
		workspaceId,
		name: input.name,
		short: input.short || "",
		kind: input.kind || "Warehouse",
		contact: input.contact || "",
		address: input.address || "",
		lat: numericOrNull(input.lat),
		lng: numericOrNull(input.lng),
		approx: input.approx ?? false,
		updatedBy: input.updatedBy || "",
		updatedAt: new Date(),
	};
	if (input.id && /^[0-9a-f-]{36}$/i.test(input.id)) {
		await db
			.update(wholesaleSites)
			.set(values)
			.where(eq(wholesaleSites.id, input.id));
		const [row] = await db
			.select()
			.from(wholesaleSites)
			.where(eq(wholesaleSites.id, input.id))
			.limit(1);
		if (!row) throw new Error("Site save failed");
		return siteFromRow(row);
	}
	const [row] = await db.insert(wholesaleSites).values(values).returning();
	return siteFromRow(row);
}

export async function setSyncState(patch: {
	status?: string;
	lastError?: string | null;
	lastSyncedAt?: Date | null;
}): Promise<void> {
	await ensureWholesaleSchema();
	const workspaceId = currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace is active");
	const [existing] = await db
		.select()
		.from(wholesaleSyncState)
		.where(eq(wholesaleSyncState.workspaceId, workspaceId))
		.limit(1);
	const values = {
		workspaceId,
		status: patch.status ?? existing?.status ?? "idle",
		lastError:
			patch.lastError === undefined
				? (existing?.lastError ?? null)
				: patch.lastError,
		lastSyncedAt:
			patch.lastSyncedAt === undefined
				? (existing?.lastSyncedAt ?? null)
				: patch.lastSyncedAt,
		updatedAt: new Date(),
	};
	if (existing) {
		await db
			.update(wholesaleSyncState)
			.set(values)
			.where(eq(wholesaleSyncState.workspaceId, workspaceId));
	} else {
		await db.insert(wholesaleSyncState).values(values);
	}
}
