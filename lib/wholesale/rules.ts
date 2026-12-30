import { GOAL, WARM } from "./constants";
import { daysAgo, monthKey, today } from "./dates";
import { haversineKm, hasCoords, roadMiles, type LatLng } from "./geo";
import type {
	Place,
	ShopifyWholesaleCustomer,
	WholesaleCustomer,
	WholesaleShipment,
	WholesaleSite,
} from "./types";

export function isWholesaleAccount(r: WholesaleCustomer): boolean {
	return r.wholesale === true;
}

export function closedOn(r: WholesaleCustomer): string {
	return r.stage === "Ordering"
		? r.orderedAt || r.lastTouch || r.updatedAt || ""
		: "";
}

export function stampOrder(
	oldStage: string | undefined,
	rec: WholesaleCustomer,
	now = new Date(),
): WholesaleCustomer {
	if (rec.stage === "Ordering" && oldStage !== "Ordering") {
		return { ...rec, orderedAt: today(now) };
	}
	return rec;
}

export function monthWins(
	accounts: WholesaleCustomer[],
	mk: string,
): WholesaleCustomer[] {
	return accounts.filter(
		(r) => isWholesaleAccount(r) && closedOn(r).slice(0, 7) === mk,
	);
}

export function goalStatus(
	wins: number,
	now = new Date(),
): {
	n: number;
	need: number;
	expected: number;
	left: number;
	perWeek: number;
	label: "Goal hit" | "On track" | "Behind pace";
	tone: "g" | "r";
} {
	const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
	const day = now.getDate();
	const left = dim - day;
	const need = Math.max(0, GOAL - wins);
	const expected = Math.round((GOAL * day) / dim);
	const perWeek = left > 0 ? need / (left / 7) : need;
	const label =
		wins >= GOAL ? "Goal hit" : wins >= expected ? "On track" : "Behind pace";
	return {
		n: wins,
		need,
		expected,
		left,
		perWeek,
		label,
		tone: label === "Behind pace" ? "r" : "g",
	};
}

export function warmAccounts(accounts: WholesaleCustomer[]): WholesaleCustomer[] {
	return accounts
		.filter(
			(r) =>
				isWholesaleAccount(r) &&
				(WARM as readonly string[]).includes(r.stage),
		)
		.sort(
			(a, b) =>
				(WARM as readonly string[]).indexOf(a.stage) -
					(WARM as readonly string[]).indexOf(b.stage) ||
				(a.lastTouch || "").localeCompare(b.lastTouch || ""),
		);
}

export type TodoKind = "reply" | "feedback" | "ship" | "follow" | "last";

export type TodoItem =
	| {
			kind: Exclude<TodoKind, "ship">;
			r: WholesaleCustomer;
			title: string;
			why: string;
			age: number;
	  }
	| {
			kind: "ship";
			s: WholesaleShipment;
			title: string;
			why: string;
			age: number;
	  };

export function todos(
	accounts: WholesaleCustomer[],
	ships: WholesaleShipment[],
	now = Date.now(),
): TodoItem[] {
	const out: TodoItem[] = [];
	for (const r of accounts.filter(isWholesaleAccount)) {
		if (r.waitingOn === "us") {
			out.push({
				kind: "reply",
				r,
				title: r.name,
				why: r.nextStep || "They replied; we owe an answer",
				age: daysAgo(r.lastTouch, now),
			});
		} else if (r.stage === "Outreach sent" && daysAgo(r.lastTouch, now) >= 7) {
			out.push({
				kind: "follow",
				r,
				title: r.name,
				why: `No reply in ${daysAgo(r.lastTouch, now)} days: send the follow-up`,
				age: daysAgo(r.lastTouch, now),
			});
		} else if (r.stage === "Tasting" && daysAgo(r.lastTouch, now) >= 5) {
			out.push({
				kind: "feedback",
				r,
				title: r.name,
				why: `Samples landed ${daysAgo(r.lastTouch, now)} days ago: ask what they thought`,
				age: daysAgo(r.lastTouch, now),
			});
		} else if (r.stage === "Followed up" && daysAgo(r.lastTouch, now) >= 10) {
			out.push({
				kind: "last",
				r,
				title: r.name,
				why: `Followed up ${daysAgo(r.lastTouch, now)} days ago: last bump or close`,
				age: daysAgo(r.lastTouch, now),
			});
		}
	}
	for (const s of ships.filter((row) => row.status === "Check status")) {
		out.push({
			kind: "ship",
			s,
			title: laneName(s),
			why: "Confirm delivery and log times",
			age: 0,
		});
	}
	const rank: Record<TodoKind, number> = {
		reply: 0,
		feedback: 1,
		ship: 2,
		follow: 3,
		last: 4,
	};
	return out.sort((a, b) => rank[a.kind] - rank[b.kind] || b.age - a.age);
}

export function laneName(s: WholesaleShipment): string {
	return `${s.from?.name || "?"} → ${s.to?.name || "?"}`;
}

export function shipPos(
	s: WholesaleShipment,
	t: number,
): { lat: number; lng: number; f: number; state: string } | null {
	const a = s.from;
	const b = s.to;
	if (!hasCoords(a) || !hasCoords(b)) return null;
	const pick = s.pickupAt;
	const eta = s.deliveredAt || s.etaAt;
	if (s.deliveredAt && t >= s.deliveredAt) {
		return { lat: b.lat, lng: b.lng, f: 1, state: "Delivered" };
	}
	if (!pick || t < pick) {
		return {
			lat: a.lat,
			lng: a.lng,
			f: 0,
			state: s.status === "Delayed" ? "Delayed" : "Not picked up",
		};
	}
	const ck = (s.checkins || [])
		.filter((c) => c.at <= t && hasCoords(c))
		.sort((x, y) => y.at - x.at)[0];
	let from: { lat: number; lng: number } = a;
	let t0 = pick;
	if (ck && hasCoords(ck)) {
		from = ck;
		t0 = ck.at;
	}
	let f = eta && eta > t0 ? (t - t0) / (eta - t0) : 0.5;
	const over = Boolean(eta && t > eta && !s.deliveredAt);
	f = Math.max(0, Math.min(over ? 0.97 : 1, f));
	const lat = from.lat + (b.lat - from.lat) * f;
	const lng = from.lng + (b.lng - from.lng) * f;
	const tot = haversineKm(a, b) || 1;
	const rem = haversineKm({ lat, lng }, b);
	return {
		lat,
		lng,
		f: Math.max(0, Math.min(1, 1 - rem / tot)),
		state: over ? "Past ETA" : ck ? "From last check-in" : "Estimated",
	};
}

export function onRoad(s: WholesaleShipment, t: number): boolean {
	return (
		!!s.pickupAt &&
		s.pickupAt <= t &&
		!(s.deliveredAt && s.deliveredAt <= t) &&
		!(s.status === "Delivered" && !s.deliveredAt) &&
		s.status !== "Check status"
	);
}

export function warehouse(sites: WholesaleSite[]): {
	name: string;
	address: string;
	lat: number;
	lng: number;
} {
	const found = sites.find((s) => s.kind === "Warehouse" && hasCoords(s));
	if (found && hasCoords(found)) {
		return {
			name: found.name,
			address: found.address,
			lat: found.lat,
			lng: found.lng,
		};
	}
	return {
		name: "Warehouse (add a site)",
		address: "United States",
		lat: 39.83,
		lng: -98.58,
	};
}

export function routeOrder(
	accounts: WholesaleCustomer[],
	routeIds: Iterable<string>,
	sites: WholesaleSite[],
): Array<WholesaleCustomer & LatLng> {
	const ids = new Set(routeIds);
	let left = accounts.filter(
		(r): r is WholesaleCustomer & LatLng => ids.has(r.id) && hasCoords(r),
	);
	let cur: { lat: number; lng: number } = warehouse(sites);
	const out: Array<WholesaleCustomer & LatLng> = [];
	while (left.length) {
		left = [...left].sort(
			(a, b) =>
				haversineKm(cur, a as { lat: number; lng: number }) -
				haversineKm(cur, b as { lat: number; lng: number }),
		);
		const next = left.shift();
		if (!next || !hasCoords(next)) break;
		cur = next;
		out.push(next);
	}
	return out;
}

export function routeSummary(
	stops: WholesaleCustomer[],
	sites: WholesaleSite[],
): { miles: number; minutes: number; legs: number[] } {
	let cur: { lat: number; lng: number } = warehouse(sites);
	let totKm = 0;
	const legs: number[] = [];
	for (const stop of stops) {
		if (!hasCoords(stop)) continue;
		const km = haversineKm(cur, stop) * 1.3;
		totKm += km;
		legs.push(km * 0.621);
		cur = stop;
	}
	const miles = totKm * 0.621;
	return {
		miles,
		minutes: Math.round((miles / 22) * 60 + stops.length * 10),
		legs,
	};
}

export function mapsDirUrl(
	stops: WholesaleCustomer[],
	sites: WholesaleSite[],
): string {
	const wh = warehouse(sites);
	const addrs = [
		wh.address,
		...stops.slice(0, 9).map((r) =>
			r.address && !/not given/.test(r.address)
				? r.address
				: `${r.lat},${r.lng}`,
		),
	];
	return `https://www.google.com/maps/dir/${addrs.map(encodeURIComponent).join("/")}`;
}

export function applyWholesaleScan(
	customer: WholesaleCustomer,
	wholesale: boolean,
	why: string,
): WholesaleCustomer | null {
	if (customer.wholesaleManual) return null;
	return {
		...customer,
		wholesale,
		wholesaleWhy: why,
	};
}

export function applyManualWholesale(
	customer: WholesaleCustomer,
	wholesale: boolean,
): WholesaleCustomer {
	return {
		...customer,
		wholesale,
		wholesaleManual: true,
		wholesaleWhy: "Set by hand",
	};
}

export function mergeShopifyFields(
	existing: WholesaleCustomer | null,
	incoming: Partial<WholesaleCustomer> & { email: string },
): WholesaleCustomer {
	const base = existing ?? emptyCustomer(incoming.email);
	const next: WholesaleCustomer = {
		...base,
		email: incoming.email.toLowerCase(),
		shopifyCustomerId: incoming.shopifyCustomerId ?? base.shopifyCustomerId,
		company: base.company || incoming.company || "",
		tags: incoming.tags || base.tags || "",
		orders: incoming.orders ?? base.orders,
		orderIds: incoming.orderIds ?? base.orderIds,
		spent: incoming.spent ?? base.spent,
		name:
			base.name ||
			incoming.name ||
			incoming.company ||
			incoming.email,
		area: base.area || incoming.area || "",
		address: base.address || incoming.address || "",
		source: base.source || incoming.source || "Shopify sync",
	};
	if (existing?.wholesaleManual) {
		next.wholesale = existing.wholesale;
		next.wholesaleManual = true;
		next.wholesaleWhy = existing.wholesaleWhy;
	}
	return next;
}

export function emptyCustomer(email: string): WholesaleCustomer {
	const day = today();
	return {
		id: "",
		email: email.toLowerCase(),
		name: "",
		company: "",
		tags: "",
		orders: 0,
		orderIds: [],
		spent: 0,
		stage: "Outreach sent",
		waitingOn: "them",
		owner: "",
		city: "Other",
		area: "",
		address: "",
		lat: null,
		lng: null,
		approx: true,
		nextStep: "",
		notes: "",
		lastTouch: day,
		firstContact: day,
		source: "",
		orderedAt: "",
		updatedAt: day,
		updatedBy: "",
		thread: "",
		log: [],
		verified: null,
		wholesale: null,
		wholesaleManual: false,
		wholesaleWhy: "",
		shopifyCustomerId: null,
	};
}

export function csvCustomerId(email: string): string {
	return `c_${email.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
}

const WHOLESALE_TAG = /\b(wholesale|b2b|reseller|distributor|trade)\b/i;
const EMPTY_COMPANY =
	/^(none|n\/a|na|n\.a\.|null|undefined|-|\.|select|please select|- select -)$/i;

function companyName(value: string | null | undefined): string {
	const name = (value || "").trim();
	if (!name || EMPTY_COMPANY.test(name)) return "";
	return name;
}

export function isShopifyWholesaleCustomer(
	customer: WholesaleCustomer,
): boolean {
	return (
		Boolean(customer.shopifyCustomerId) ||
		/shopify/i.test(customer.source) ||
		/@shopify\.invalid$/i.test(customer.email)
	);
}

export function detectWholesaleFromShopify(input: {
	tags?: string[] | string;
	company?: string;
	taxExempt?: boolean;
	companyNames?: string[];
}): { wholesale: boolean; why: string } {
	const tags = Array.isArray(input.tags)
		? input.tags
		: (input.tags || "")
				.split(",")
				.map((tag) => tag.trim())
				.filter(Boolean);
	const tagged = tags.find((tag) => WHOLESALE_TAG.test(tag));
	if (tagged) return { wholesale: true, why: `Shopify tag ${tagged}` };
	const company =
		(input.companyNames || []).map((name) => companyName(name)).find(Boolean) ||
		companyName(input.company);
	if (company) return { wholesale: true, why: `Shopify company ${company}` };
	if (input.taxExempt) return { wholesale: true, why: "Shopify tax exempt" };
	return {
		wholesale: false,
		why: "No wholesale signals on the Shopify customer",
	};
}

export function localWholesaleCustomers(
	customers: WholesaleCustomer[],
): WholesaleCustomer[] {
	return customers.filter((customer) => !isShopifyWholesaleCustomer(customer));
}

/** Shopify wholesale accounts that belong in this workspace's schema. */
export function shopifyAccountsToStore(
	customers: WholesaleCustomer[],
): WholesaleCustomer[] {
	return customers.filter(
		(customer) =>
			isShopifyWholesaleCustomer(customer) &&
			(customer.wholesale === true || customer.wholesaleManual),
	);
}

/** Accounts the desk can show from the workspace schema without waiting on Shopify. */
export function visibleWholesaleCustomers(
	customers: WholesaleCustomer[],
	shopConnected: boolean,
): WholesaleCustomer[] {
	const scoped = shopConnected
		? customers
		: localWholesaleCustomers(customers);
	return scoped.filter(
		(customer) =>
			customer.wholesale === true ||
			customer.wholesaleManual ||
			!isShopifyWholesaleCustomer(customer),
	);
}

function shopifyNumericId(gid: string): string {
	return gid.split("/").pop()?.trim() || gid;
}

function overlayShopifyCustomer(
	live: ShopifyWholesaleCustomer,
	saved: WholesaleCustomer | undefined,
): WholesaleCustomer {
	const shopifyCustomerId = shopifyNumericId(live.id);
	const email = live.email || saved?.email || `${shopifyCustomerId}@shopify.invalid`;
	const base = saved ?? emptyCustomer(email);
	const detected = detectWholesaleFromShopify({
		tags: live.tags,
		company: live.company,
		taxExempt: live.taxExempt,
		companyNames: live.companyNames,
	});
	const next: WholesaleCustomer = {
		...base,
		id: saved?.id || shopifyCustomerId || csvCustomerId(email),
		email,
		name: live.name || live.company || email,
		company: live.company,
		tags: live.tags.join(", "),
		orders: live.orders,
		spent: live.spent,
		area: live.city || base.area,
		address: live.address || base.address,
		source: "Shopify",
		shopifyCustomerId,
		wholesale: detected.wholesale,
		wholesaleWhy: detected.why,
	};
	if (saved?.wholesaleManual) {
		next.wholesale = saved.wholesale;
		next.wholesaleManual = true;
		next.wholesaleWhy = saved.wholesaleWhy;
	}
	if (!saved && live.orders > 0) {
		next.stage = "Ordering";
		next.orderedAt = next.orderedAt || "2000-01-01";
	}
	return next;
}

export function customersFromShopify(input: {
	live: ShopifyWholesaleCustomer[];
	saved: WholesaleCustomer[];
}): WholesaleCustomer[] {
	const byShopifyId = new Map<string, WholesaleCustomer>();
	const byEmail = new Map<string, WholesaleCustomer>();
	for (const customer of input.saved) {
		if (customer.shopifyCustomerId) {
			byShopifyId.set(customer.shopifyCustomerId, customer);
		}
		if (customer.email) byEmail.set(customer.email.toLowerCase(), customer);
	}
	const used = new Set<string>();
	const live = input.live.map((row) => {
		const shopifyCustomerId = shopifyNumericId(row.id);
		const saved =
			byShopifyId.get(shopifyCustomerId) ||
			(row.email ? byEmail.get(row.email.toLowerCase()) : undefined);
		if (saved) used.add(saved.id);
		return overlayShopifyCustomer(row, saved);
	});
	const local = input.saved.filter(
		(customer) =>
			!used.has(customer.id) && !isShopifyWholesaleCustomer(customer),
	);
	return [...live, ...local].filter(
		(customer) =>
			customer.wholesale === true ||
			customer.wholesaleManual ||
			!isShopifyWholesaleCustomer(customer),
	);
}

export function currentMonthWins(accounts: WholesaleCustomer[], now = new Date()) {
	return monthWins(accounts, monthKey(now));
}

export { GOAL, monthKey, roadMiles };
export type { Place };
