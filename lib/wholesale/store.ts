import { and, eq, inArray, sql } from "drizzle-orm";
import { after } from "next/server";
import { db, unscopedQuery } from "@/db";
import {
	wholesaleCustomers,
	wholesaleShipments,
	wholesaleSites,
	wholesaleSyncState,
} from "@/db/schema";
import { currentBrand, currentWorkspaceId, runWithWorkspace } from "@/lib/workspace";
import { ensureWholesaleSchema } from "./ddl";
import { searchAddresses } from "./geocode";
import { accountGeocodeQuery, hasCoords } from "./geo";
import {
	csvCustomerId,
	emptyCustomer,
	isShopifyWholesaleCustomer,
	mergeShopifyFields,
	shopifyAccountsToStore,
	visibleWholesaleCustomers,
} from "./rules";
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

function asDate(value: unknown): Date {
	if (value instanceof Date) return value;
	const parsed = new Date(String(value ?? ""));
	return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function asDateOrNull(value: unknown): Date | null {
	if (value == null || value === "") return null;
	const parsed = asDate(value);
	return parsed;
}

function asRecordRows(value: unknown): Record<string, unknown>[] {
	return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function customerFromDb(row: Record<string, unknown>): WholesaleCustomer {
	return customerFromRow({
		id: String(row.id ?? ""),
		workspaceId: String(row.workspace_id ?? ""),
		externalId: String(row.external_id ?? ""),
		shopifyCustomerId:
			row.shopify_customer_id == null ? null : String(row.shopify_customer_id),
		email: String(row.email ?? ""),
		name: String(row.name ?? ""),
		company: String(row.company ?? ""),
		tags: String(row.tags ?? ""),
		orders: Number(row.orders) || 0,
		orderIds: Array.isArray(row.order_ids) ? (row.order_ids as string[]) : [],
		spent: String(row.spent ?? "0"),
		stage: String(row.stage ?? "Outreach sent"),
		waitingOn: String(row.waiting_on ?? "them"),
		owner: String(row.owner ?? ""),
		city: String(row.city ?? "Other"),
		area: String(row.area ?? ""),
		address: String(row.address ?? ""),
		lat: row.lat == null ? null : String(row.lat),
		lng: row.lng == null ? null : String(row.lng),
		approx: Boolean(row.approx),
		nextStep: String(row.next_step ?? ""),
		notes: String(row.notes ?? ""),
		lastTouch: String(row.last_touch ?? ""),
		firstContact: String(row.first_contact ?? ""),
		source: String(row.source ?? ""),
		orderedAt: String(row.ordered_at ?? ""),
		thread: String(row.thread ?? ""),
		log: Array.isArray(row.log) ? row.log : [],
		verified: typeof row.verified === "boolean" ? row.verified : null,
		wholesale: typeof row.wholesale === "boolean" ? row.wholesale : null,
		wholesaleManual: Boolean(row.wholesale_manual),
		wholesaleWhy: String(row.wholesale_why ?? ""),
		updatedBy: String(row.updated_by ?? ""),
		createdAt: asDate(row.created_at),
		updatedAt: asDate(row.updated_at),
	});
}

function shipmentFromDb(row: Record<string, unknown>): WholesaleShipment {
	return shipmentFromRow({
		id: String(row.id ?? ""),
		workspaceId: String(row.workspace_id ?? ""),
		fromPlace:
			row.from_place && typeof row.from_place === "object"
				? (row.from_place as Record<string, unknown>)
				: null,
		toPlace:
			row.to_place && typeof row.to_place === "object"
				? (row.to_place as Record<string, unknown>)
				: null,
		carrier: String(row.carrier ?? ""),
		mode: String(row.mode ?? "LTL"),
		ref: String(row.ref ?? ""),
		pallets: String(row.pallets ?? ""),
		contents: String(row.contents ?? ""),
		pickupAt: asDateOrNull(row.pickup_at),
		etaAt: asDateOrNull(row.eta_at),
		deliveredAt: asDateOrNull(row.delivered_at),
		status: String(row.status ?? "Booked"),
		trackUrl: String(row.track_url ?? ""),
		notes: String(row.notes ?? ""),
		checkins: Array.isArray(row.checkins) ? row.checkins : [],
		updatedBy: String(row.updated_by ?? ""),
		createdAt: asDate(row.created_at),
		updatedAt: asDate(row.updated_at),
	});
}

function siteFromDb(row: Record<string, unknown>): WholesaleSite {
	return siteFromRow({
		id: String(row.id ?? ""),
		workspaceId: String(row.workspace_id ?? ""),
		name: String(row.name ?? ""),
		short: String(row.short ?? ""),
		kind: String(row.kind ?? "Warehouse"),
		contact: String(row.contact ?? ""),
		address: String(row.address ?? ""),
		lat: row.lat == null ? null : String(row.lat),
		lng: row.lng == null ? null : String(row.lng),
		approx: Boolean(row.approx),
		updatedBy: String(row.updated_by ?? ""),
		createdAt: asDate(row.created_at),
		updatedAt: asDate(row.updated_at),
	});
}

function numericOrNull(value: number | null | undefined): string | null {
	return value == null || Number.isNaN(value) ? null : String(value);
}

function workspaceId(): string {
	const id = currentWorkspaceId();
	if (!id) throw new Error("No workspace is active");
	return id;
}

export async function loadSavedWholesaleState(): Promise<WholesaleState> {
	await ensureWholesaleSchema();
	const id = workspaceId();
	const [bundleRow] = await unscopedQuery<Record<string, unknown>>(
		`SELECT
			COALESCE((
				SELECT json_agg(to_jsonb(c) ORDER BY c.name)
				FROM wholesale_customers c
				WHERE c.workspace_id = $1::uuid
			), '[]'::json) AS customers,
			COALESCE((
				SELECT json_agg(to_jsonb(s) ORDER BY s.updated_at DESC)
				FROM wholesale_shipments s
				WHERE s.workspace_id = $1::uuid
			), '[]'::json) AS shipments,
			COALESCE((
				SELECT json_agg(to_jsonb(t) ORDER BY t.name)
				FROM wholesale_sites t
				WHERE t.workspace_id = $1::uuid
			), '[]'::json) AS sites,
			(
				SELECT to_jsonb(y)
				FROM wholesale_sync_state y
				WHERE y.workspace_id = $1::uuid
			) AS sync`,
		[id],
	);
	const bundle = bundleRow ?? {};
	const customers = asRecordRows(bundle.customers);
	const shipments = asRecordRows(bundle.shipments);
	const sites = asRecordRows(bundle.sites);
	const syncRow =
		bundle.sync && typeof bundle.sync === "object"
			? (bundle.sync as Record<string, unknown>)
			: null;
	const brand = currentBrand();
	const shopConnected = Boolean(brand?.shopifyShopDomain?.trim());
	const lastSyncedAt = syncRow?.last_synced_at
		? asDate(syncRow.last_synced_at).toISOString()
		: null;
	const sync: WholesaleSyncState = {
		lastSyncedAt,
		lastError:
			syncRow?.last_error == null ? null : String(syncRow.last_error),
		status: syncRow?.status == null ? "idle" : String(syncRow.status),
		shopConnected,
		shopDomain: brand?.shopifyShopDomain ?? null,
		gmailConnected: Boolean(brand?.gmailConnected),
		gmailMailbox: brand?.gmailMailbox ?? null,
	};
	return {
		customers: customers.map(customerFromDb),
		shipments: shipments.map(shipmentFromDb),
		sites: sites.map(siteFromDb),
		sync,
		me: "team",
	};
}

const persistInflight = new Map<string, Promise<void>>();
const refreshInflight = new Map<string, Promise<WholesaleState>>();
const geocodeInflight = new Map<string, Promise<void>>();
const visibleStateCache = new Map<string, { at: number; state: WholesaleState }>();
const REFRESH_TTL_MS = 60_000;
const VISIBLE_STATE_TTL_MS = 30_000;

function dropVisibleState(id = workspaceId()): void {
	visibleStateCache.delete(id);
}

function customerValues(input: WholesaleCustomer, workspace: string) {
	const externalId =
		input.id ||
		(input.email ? csvCustomerId(input.email) : `c${Date.now()}`);
	return {
		workspaceId: workspace,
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
}

function shopifySnapshotStale(saved: WholesaleState): boolean {
	if (!saved.sync.shopConnected) return false;
	if (!saved.customers.some(isShopifyWholesaleCustomer)) return true;
	const last = saved.sync.lastSyncedAt;
	if (!last) return true;
	return Date.now() - Date.parse(last) > REFRESH_TTL_MS;
}

function visibleSavedState(saved: WholesaleState): WholesaleState {
	return {
		...saved,
		customers: visibleWholesaleCustomers(
			saved.customers,
			saved.sync.shopConnected,
		),
	};
}

export async function persistShopifyWholesaleCustomers(
	customers: WholesaleCustomer[],
): Promise<void> {
	const id = workspaceId();
	const pending = persistInflight.get(id);
	if (pending) return pending;
	const work = (async () => {
		await ensureWholesaleSchema();
		const saved = await loadSavedWholesaleState();
		const manuals = new Map(
			saved.customers
				.filter((customer) => customer.wholesaleManual)
				.map((customer) => [customer.id, customer]),
		);
		const incoming = shopifyAccountsToStore(customers).map((customer) => {
			const manual = manuals.get(customer.id);
			if (!manual) return customer;
			return {
				...customer,
				wholesale: manual.wholesale,
				wholesaleManual: true,
				wholesaleWhy: manual.wholesaleWhy,
			};
		});
		const keep = incoming.map((customer) => customer.id);
		const rows = incoming.map((customer) => customerValues(customer, id));
		const chunk = 40;
		for (let index = 0; index < rows.length; index += chunk) {
			const slice = rows.slice(index, index + chunk);
			if (!slice.length) continue;
			await db
				.insert(wholesaleCustomers)
				.values(slice)
				.onConflictDoUpdate({
					target: [
						wholesaleCustomers.workspaceId,
						wholesaleCustomers.externalId,
					],
					set: {
						shopifyCustomerId: sql`excluded.shopify_customer_id`,
						email: sql`excluded.email`,
						name: sql`excluded.name`,
						company: sql`excluded.company`,
						tags: sql`excluded.tags`,
						orders: sql`excluded.orders`,
						orderIds: sql`excluded.order_ids`,
						spent: sql`excluded.spent`,
						stage: sql`excluded.stage`,
						waitingOn: sql`excluded.waiting_on`,
						owner: sql`excluded.owner`,
						city: sql`excluded.city`,
						area: sql`excluded.area`,
						address: sql`excluded.address`,
						lat: sql`coalesce(excluded.lat, ${wholesaleCustomers.lat})`,
						lng: sql`coalesce(excluded.lng, ${wholesaleCustomers.lng})`,
						approx: sql`case when excluded.lat is null then ${wholesaleCustomers.approx} else excluded.approx end`,
						nextStep: sql`excluded.next_step`,
						notes: sql`excluded.notes`,
						lastTouch: sql`excluded.last_touch`,
						firstContact: sql`excluded.first_contact`,
						source: sql`excluded.source`,
						orderedAt: sql`excluded.ordered_at`,
						thread: sql`excluded.thread`,
						log: sql`excluded.log`,
						verified: sql`excluded.verified`,
						wholesale: sql`excluded.wholesale`,
						wholesaleManual: sql`excluded.wholesale_manual`,
						wholesaleWhy: sql`excluded.wholesale_why`,
						updatedBy: sql`excluded.updated_by`,
						updatedAt: new Date(),
					},
				});
		}
		const stale = saved.customers.filter(
			(customer) =>
				isShopifyWholesaleCustomer(customer) &&
				!customer.wholesaleManual &&
				!keep.includes(customer.id),
		);
		if (stale.length) {
			await db
				.delete(wholesaleCustomers)
				.where(
					and(
						eq(wholesaleCustomers.workspaceId, id),
						inArray(
							wholesaleCustomers.externalId,
							stale.map((customer) => customer.id),
						),
					),
				);
		}
		await setSyncState({
			status: "idle",
			lastError: null,
			lastSyncedAt: new Date(),
		});
		dropVisibleState(id);
	})().finally(() => {
		persistInflight.delete(id);
	});
	persistInflight.set(id, work);
	return work;
}

export async function refreshWholesaleFromShopify(): Promise<WholesaleState> {
	const id = workspaceId();
	const pending = refreshInflight.get(id);
	if (pending) return pending;
	const work = (async () => {
		const saved = await loadSavedWholesaleState();
		const { withLiveShopifyCustomers } = await import("./shopify");
		await setSyncState({ status: "syncing", lastError: null });
		try {
			const live = await withLiveShopifyCustomers(saved, {
				refreshShopify: true,
			});
			if (live.sync.shopConnected) {
				await persistShopifyWholesaleCustomers(live.customers);
			}
			return visibleSavedState(await loadSavedWholesaleState());
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			await setSyncState({ status: "error", lastError: message });
			if (saved.customers.some(isShopifyWholesaleCustomer)) {
				return visibleSavedState(saved);
			}
			throw error;
		}
	})().finally(() => {
		refreshInflight.delete(id);
	});
	refreshInflight.set(id, work);
	return work;
}

function scheduleWholesaleRefresh(): void {
	const id = currentWorkspaceId();
	if (!id || refreshInflight.has(id)) return;
	const run = () =>
		runWithWorkspace(id, () => refreshWholesaleFromShopify()).catch(
			(error) => {
				console.error("[wholesale] background Shopify refresh failed", error);
			},
		);
	try {
		after(run);
	} catch {
		void run();
	}
}

function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function needsGeocode(state: WholesaleState): boolean {
	return state.customers.some(
		(customer) =>
			!hasCoords(customer) && accountGeocodeQuery(customer).length >= 3,
	);
}

async function geocodeMissingWholesaleCoords(): Promise<void> {
	const saved = visibleSavedState(await loadSavedWholesaleState());
	for (const customer of saved.customers) {
		if (hasCoords(customer)) continue;
		const query = accountGeocodeQuery(customer);
		if (query.length < 3) continue;
		try {
			let hit = (await searchAddresses(query))[0];
			if (!hit) {
				await sleep(400);
				hit = (await searchAddresses(query))[0];
			}
			if (hit) {
				await db
					.update(wholesaleCustomers)
					.set({
						lat: String(hit.lat),
						lng: String(hit.lng),
						approx: true,
						updatedAt: new Date(),
					})
					.where(
						and(
							eq(wholesaleCustomers.workspaceId, workspaceId()),
							eq(wholesaleCustomers.externalId, customer.id),
						),
					);
				dropVisibleState();
			}
		} catch (error) {
			console.error("[wholesale] geocode failed", customer.id, error);
		}
		await sleep(300);
	}
}

function scheduleWholesaleGeocode(state?: WholesaleState): void {
	const id = currentWorkspaceId();
	if (!id || geocodeInflight.has(id)) return;
	if (state && !needsGeocode(state)) return;
	const work = runWithWorkspace(id, () => geocodeMissingWholesaleCoords())
		.catch((error) => {
			console.error("[wholesale] background geocode failed", error);
		})
		.finally(() => {
			geocodeInflight.delete(id);
		});
	geocodeInflight.set(id, work);
	try {
		after(() => work);
	} catch {
		void work;
	}
}

export async function loadWholesaleState(options?: {
	refreshShopify?: boolean;
}): Promise<WholesaleState> {
	if (options?.refreshShopify) {
		const refreshed = await refreshWholesaleFromShopify();
		scheduleWholesaleGeocode(refreshed);
		return refreshed;
	}
	const id = workspaceId();
	const cached = visibleStateCache.get(id);
	if (cached && Date.now() - cached.at < VISIBLE_STATE_TTL_MS) {
		if (shopifySnapshotStale(cached.state)) scheduleWholesaleRefresh();
		scheduleWholesaleGeocode(cached.state);
		return cached.state;
	}
	const saved = visibleSavedState(await loadSavedWholesaleState());
	if (shopifySnapshotStale(saved)) {
		scheduleWholesaleRefresh();
		const next = {
			...saved,
			sync: {
				...saved.sync,
				status: saved.sync.status === "error" ? "error" : "syncing",
			},
		};
		visibleStateCache.set(id, { at: Date.now(), state: next });
		scheduleWholesaleGeocode(next);
		return next;
	}
	visibleStateCache.set(id, { at: Date.now(), state: saved });
	scheduleWholesaleGeocode(saved);
	return saved;
}

async function getSavedCustomerByExternalId(
	externalId: string,
): Promise<WholesaleCustomer | null> {
	await ensureWholesaleSchema();
	const id = workspaceId();
	const [row] = await db
		.select()
		.from(wholesaleCustomers)
		.where(
			and(
				eq(wholesaleCustomers.workspaceId, id),
				eq(wholesaleCustomers.externalId, externalId),
			),
		)
		.limit(1);
	return row ? customerFromRow(row) : null;
}

export async function getCustomerByExternalId(
	externalId: string,
): Promise<WholesaleCustomer | null> {
	const state = await loadWholesaleState();
	return state.customers.find((customer) => customer.id === externalId) ?? null;
}

export async function findCustomerByEmail(
	email: string,
): Promise<WholesaleCustomer | null> {
	const needle = email.toLowerCase();
	const state = await loadWholesaleState();
	return (
		state.customers.find((customer) => customer.email === needle) ?? null
	);
}

export async function saveCustomer(
	input: WholesaleCustomer,
): Promise<WholesaleCustomer> {
	await ensureWholesaleSchema();
	const id = workspaceId();
	const externalId =
		input.id ||
		(input.email ? csvCustomerId(input.email) : `c${Date.now()}`);
	const existing = await getSavedCustomerByExternalId(externalId);
	const values = {
		workspaceId: id,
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
	const { workspaceId: _workspaceId, externalId: _externalId, ...updates } =
		values;
	await db
		.insert(wholesaleCustomers)
		.values(values)
		.onConflictDoUpdate({
			target: [wholesaleCustomers.workspaceId, wholesaleCustomers.externalId],
			set: updates,
		});
	const saved = await getSavedCustomerByExternalId(externalId);
	if (!saved) throw new Error("Customer save failed");
	dropVisibleState(id);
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
		(email ? await findSavedCustomerByEmail(email) : null) ??
		(incoming.shopifyCustomerId
			? await getSavedCustomerByExternalId(incoming.shopifyCustomerId)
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

async function findSavedCustomerByEmail(
	email: string,
): Promise<WholesaleCustomer | null> {
	await ensureWholesaleSchema();
	const id = workspaceId();
	const [row] = await db
		.select()
		.from(wholesaleCustomers)
		.where(
			and(
				eq(wholesaleCustomers.workspaceId, id),
				eq(wholesaleCustomers.email, email.toLowerCase()),
			),
		)
		.limit(1);
	return row ? customerFromRow(row) : null;
}

export async function saveShipment(
	input: WholesaleShipment,
): Promise<WholesaleShipment> {
	await ensureWholesaleSchema();
	const id = workspaceId();
	const values = {
		workspaceId: id,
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
			.where(
				and(
					eq(wholesaleShipments.workspaceId, id),
					eq(wholesaleShipments.id, input.id),
				),
			);
		const [row] = await db
			.select()
			.from(wholesaleShipments)
			.where(
				and(
					eq(wholesaleShipments.workspaceId, id),
					eq(wholesaleShipments.id, input.id),
				),
			)
			.limit(1);
		if (!row) throw new Error("Shipment save failed");
		dropVisibleState(id);
		return shipmentFromRow(row);
	}
	const [row] = await db.insert(wholesaleShipments).values(values).returning();
	dropVisibleState(id);
	return shipmentFromRow(row);
}

export async function saveSite(input: WholesaleSite): Promise<WholesaleSite> {
	await ensureWholesaleSchema();
	const id = workspaceId();
	const values = {
		workspaceId: id,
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
			.where(
				and(
					eq(wholesaleSites.workspaceId, id),
					eq(wholesaleSites.id, input.id),
				),
			);
		const [row] = await db
			.select()
			.from(wholesaleSites)
			.where(
				and(
					eq(wholesaleSites.workspaceId, id),
					eq(wholesaleSites.id, input.id),
				),
			)
			.limit(1);
		if (!row) throw new Error("Site save failed");
		dropVisibleState(id);
		return siteFromRow(row);
	}
	const [row] = await db.insert(wholesaleSites).values(values).returning();
	dropVisibleState(id);
	return siteFromRow(row);
}

export async function setSyncState(patch: {
	status?: string;
	lastError?: string | null;
	lastSyncedAt?: Date | null;
}): Promise<void> {
	await ensureWholesaleSchema();
	const id = workspaceId();
	const [existing] = await db
		.select()
		.from(wholesaleSyncState)
		.where(eq(wholesaleSyncState.workspaceId, id))
		.limit(1);
	const values = {
		workspaceId: id,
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
			.where(eq(wholesaleSyncState.workspaceId, id));
	} else {
		await db.insert(wholesaleSyncState).values(values);
	}
	dropVisibleState(id);
}
