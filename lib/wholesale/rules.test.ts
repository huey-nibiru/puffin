import { describe, expect, it } from "vitest";
import { emptyCustomer, applyManualWholesale, applyWholesaleScan, customersFromShopify, detectWholesaleFromShopify, goalStatus, localWholesaleCustomers, monthWins, onRoad, routeOrder, shipPos, shopifyAccountsToStore, stampOrder, todos, visibleWholesaleCustomers } from "./rules";
import { mergeShopifyCsv } from "./csv";
import type { WholesaleCustomer, WholesaleShipment, WholesaleSite } from "./types";

function account( partial: Partial<WholesaleCustomer> & { id: string; name: string }): WholesaleCustomer {
	return {
		...emptyCustomer(`${partial.id}@example.com`),
		wholesale: true,
		...partial,
	};
}

describe("monthly goal", () => {
	it("counts Ordering accounts whose closedOn month matches", () => {
		const now = new Date(2026, 11, 23);
		const rows = [
			account({ id: "a", name: "A", stage: "Ordering", orderedAt: "2026-12-02" }),
			account({ id: "b", name: "B", stage: "Ordering", orderedAt: "2026-11-30" }),
			account({ id: "c", name: "C", stage: "Tasting", orderedAt: "2026-12-10" }),
		];
		expect(monthWins(rows, "2026-12").map((r) => r.id)).toEqual(["a"]);
	});

	it("marks behind pace until wins catch the rounded daily pace", () => {
		const status = goalStatus(2, new Date(2026, 11, 23));
		expect(status.expected).toBe(Math.round((10 * 23) / 31));
		expect(status.label).toBe("Behind pace");
		expect(goalStatus(10, new Date(2026, 11, 23)).label).toBe("Goal hit");
	});

	it("stamps orderedAt only when stage newly becomes Ordering", () => {
		const rec = account({ id: "a", name: "A", stage: "Ordering" });
		expect(stampOrder("Tasting", rec, new Date(2026, 11, 23)).orderedAt).toBe(
			"2026-12-23",
		);
		expect(stampOrder("Ordering", rec, new Date(2026, 11, 23)).orderedAt).toBe(
			"",
		);
	});
});

describe("todos", () => {
	it("ranks reply, feedback, ship, follow, last and oldest age first", () => {
		const now = new Date(2026, 11, 23).getTime();
		const accounts = [
			account({
				id: "follow",
				name: "Follow",
				stage: "Outreach sent",
				lastTouch: "2026-12-10",
			}),
			account({
				id: "reply",
				name: "Reply",
				waitingOn: "us",
				lastTouch: "2026-12-20",
			}),
			account({
				id: "taste",
				name: "Taste",
				stage: "Tasting",
				lastTouch: "2026-12-10",
			}),
		];
		const ships: WholesaleShipment[] = [
			{
				id: "s1",
				from: { name: "WH", lat: 1, lng: 1, ref: "site:1" },
				to: { name: "A", lat: 2, lng: 2, ref: "account:a" },
				carrier: "",
				mode: "LTL",
				ref: "",
				pallets: "",
				contents: "",
				pickupAt: null,
				etaAt: null,
				deliveredAt: null,
				status: "Check status",
				trackUrl: "",
				notes: "",
				checkins: [],
				updatedBy: "",
				updatedAt: 0,
			},
		];
		expect(todos(accounts, ships, now).map((t) => t.kind)).toEqual([
			"reply",
			"feedback",
			"ship",
			"follow",
		]);
	});
});

describe("shipments", () => {
	const ship: WholesaleShipment = {
		id: "s1",
		from: { name: "WH", lat: 34, lng: -118, ref: "site:1" },
		to: { name: "A", lat: 35, lng: -118, ref: "account:a" },
		carrier: "",
		mode: "LTL",
		ref: "",
		pallets: "",
		contents: "",
		pickupAt: 1_000,
		etaAt: 2_000,
		deliveredAt: null,
		status: "In transit",
		trackUrl: "",
		notes: "",
		checkins: [],
		updatedBy: "",
		updatedAt: 0,
	};

	it("caps overdue progress at 0.97 and snaps delivered trucks to dest", () => {
		expect(shipPos(ship, 3_000)?.f).toBeCloseTo(0.97);
		expect(shipPos({ ...ship, deliveredAt: 2_500 }, 3_000)).toMatchObject({
			lat: 35,
			lng: -118,
			f: 1,
			state: "Delivered",
		});
	});

	it("treats Check status as not on the road", () => {
		expect(onRoad(ship, 1_500)).toBe(true);
		expect(onRoad({ ...ship, status: "Check status" }, 1_500)).toBe(false);
	});
});

describe("route", () => {
	it("visits ticked accounts nearest first from the warehouse", () => {
		const sites: WholesaleSite[] = [
			{
				id: "wh",
				name: "WH",
				short: "",
				kind: "Warehouse",
				contact: "",
				address: "WH",
				lat: 34,
				lng: -118,
				approx: false,
				updatedBy: "",
				updatedAt: 0,
			},
		];
		const accounts = [
			account({ id: "far", name: "Far", lat: 36, lng: -118 }),
			account({ id: "near", name: "Near", lat: 34.1, lng: -118 }),
		];
		expect(routeOrder(accounts, ["far", "near"], sites).map((r) => r.id)).toEqual(
			["near", "far"],
		);
	});
});

describe("wholesale flags", () => {
	it("never lets a scan overwrite a manual choice", () => {
		const manual = applyManualWholesale(
			account({ id: "a", name: "A", wholesale: false }),
			false,
		);
		expect(applyWholesaleScan(manual, true, "looks wholesale")).toBeNull();
	});

	it("detects wholesale only from Shopify companies on the connected store", () => {
		expect(
			detectWholesaleFromShopify({ company: "Snowdevil" }).why,
		).toContain("Snowdevil");
		expect(
			detectWholesaleFromShopify({ companyNames: ["Powderbound"] }).wholesale,
		).toBe(true);
		expect(
			detectWholesaleFromShopify({ tags: ["VIP", "Wholesale"] }).wholesale,
		).toBe(false);
		expect(detectWholesaleFromShopify({ taxExempt: true }).wholesale).toBe(
			false,
		);
		expect(
			detectWholesaleFromShopify({ tags: ["clothes"], company: "None" })
				.wholesale,
		).toBe(false);
		expect(
			detectWholesaleFromShopify({ company: "N/A" }).wholesale,
		).toBe(false);
		expect(
			detectWholesaleFromShopify({ company: "Please select" }).wholesale,
		).toBe(false);
	});

	it("drops saved Shopify customers when the shop is disconnected", () => {
		const local = localWholesaleCustomers([
			account({
				id: "local",
				name: "Local",
				source: "Added in portal",
				shopifyCustomerId: null,
			}),
			account({
				id: "1039",
				name: "Shop",
				source: "Shopify sync",
				shopifyCustomerId: "1039",
			}),
		]);
		expect(local.map((row) => row.id)).toEqual(["local"]);
	});

	it("rebuilds the customer list from live Shopify companies", () => {
		const saved = [
			applyManualWholesale(
				{
					...emptyCustomer("buyer@shop.com"),
					id: "c_buyer_shop_com",
					name: "Kept Name",
					shopifyCustomerId: "11",
					source: "Shopify sync",
					notes: "Call Friday",
				},
				true,
			),
			account({
				id: "stale",
				name: "Stale shop",
				source: "Shopify sync",
				shopifyCustomerId: "99",
			}),
			account({
				id: "local",
				name: "Local",
				source: "Added in portal",
				shopifyCustomerId: null,
			}),
		];
		const live = customersFromShopify({
			saved,
			live: [
				{
					id: "gid://shopify/Company/11",
					email: "buyer@shop.com",
					name: "Snowdevil",
					company: "Snowdevil",
					tags: [],
					orders: 3,
					spent: 120,
					city: "Ottawa",
					address: "151 O'Connor St, Ottawa, ON",
					taxExempt: false,
					companyNames: ["Snowdevil"],
				},
			],
		});
		expect(live.map((row) => row.id).sort()).toEqual(
			["c_buyer_shop_com", "local"].sort(),
		);
		const buyer = live.find((row) => row.id === "c_buyer_shop_com");
		expect(buyer?.name).toBe("Snowdevil");
		expect(buyer?.notes).toBe("Call Friday");
		expect(buyer?.wholesale).toBe(true);
		expect(buyer?.wholesaleManual).toBe(true);
		expect(buyer?.orders).toBe(3);
	});

	it("stores only Shopify wholesale accounts for the active workspace", () => {
		const stored = shopifyAccountsToStore([
			account({
				id: "11",
				name: "Harbor Cafe",
				source: "Shopify",
				shopifyCustomerId: "11",
				wholesale: true,
			}),
			account({
				id: "12",
				name: "Retail",
				source: "Shopify",
				shopifyCustomerId: "12",
				wholesale: false,
			}),
			account({
				id: "local",
				name: "Local",
				source: "Added in portal",
				shopifyCustomerId: null,
				wholesale: true,
			}),
		]);
		expect(stored.map((row) => row.id)).toEqual(["11"]);
	});

	it("shows stored wholesale accounts without waiting on a live Shopify crawl", () => {
		const rows = [
			account({
				id: "11",
				name: "Harbor Cafe",
				source: "Shopify",
				shopifyCustomerId: "11",
				wholesale: true,
			}),
			account({
				id: "12",
				name: "Retail",
				source: "Shopify",
				shopifyCustomerId: "12",
				wholesale: false,
			}),
			account({
				id: "local",
				name: "Local",
				source: "Added in portal",
				shopifyCustomerId: null,
				wholesale: true,
			}),
		];
		expect(
			visibleWholesaleCustomers(rows, true).map((row) => row.id),
		).toEqual(["11", "local"]);
		expect(
			visibleWholesaleCustomers(rows, false).map((row) => row.id),
		).toEqual(["local"]);
	});
});

describe("csv import", () => {
	it("merges by email, keeps existing name, and does not clear a manual wholesale flag", () => {
		const existing = [
			applyManualWholesale(
				{
					...emptyCustomer("buyer@shop.com"),
					id: "c_buyer_shop_com",
					name: "Kept Name",
					wholesale: true,
				},
				true,
			),
		];
		const csv = [
			"Email,First Name,Last Name,Total Orders,Total Spent,Default Address Company",
			"buyer@shop.com,Pat,Lee,3,120,New Co",
		].join("\n");
		const [row] = mergeShopifyCsv(csv, existing);
		expect(row.name).toBe("Kept Name");
		expect(row.company).toBe("New Co");
		expect(row.orders).toBe(3);
		expect(row.stage).toBe("Ordering");
		expect(row.orderedAt).toBe("2000-01-01");
		expect(row.wholesale).toBe(true);
		expect(row.wholesaleManual).toBe(true);
	});
});
