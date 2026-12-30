import { describe, expect, it } from "vitest";
import { defaultConfig } from "./constants";
import {
	applyPoFieldEdit,
	applySalesPlan,
	buildPurchaseOrders,
	bySup,
	calc,
	catalogFromShopify,
	localOperationsCatalog,
	mergeShopifyImport,
	nextPoNumber,
	receivePo,
	signPo,
	unsignPo,
} from "./rules";
import type {
	OpsConfig,
	OpsFlavor,
	OpsPo,
	OpsSupplier,
} from "./types";

function cfg(partial: Partial<OpsConfig> = {}): OpsConfig {
	return {
		...defaultConfig(),
		approvers: [
			{ key: "a", name: "Ada", email: "ada@store.test" },
			{ key: "b", name: "Bea", email: "bea@store.test" },
		],
		...partial,
	};
}

function flavor(
	id: string,
	recipe: OpsFlavor["recipe"],
	partial: Partial<OpsFlavor> = {},
): [string, OpsFlavor] {
	return [
		id,
		{
			name: id,
			sku: id,
			order: 1,
			active: true,
			recipe,
			...partial,
		},
	];
}

describe("calc", () => {
	it("multiplies recipe quantity by planned units", () => {
		const rows = calc({
			flavors: Object.fromEntries([
				flavor("tea", [{ ing: "leaf", q: 0.25 }]),
			]),
			ings: {
				leaf: { name: "Leaf", sup: "farm", unit: "kg", price: 4, onHand: 0 },
			},
			plan: { bottles: { tea: 10 } },
			cfg: cfg(),
			pos: {},
		});
		expect(rows.leaf.need).toBe(2.5);
		expect(rows.leaf.gross).toBe(2.5);
		expect(rows.leaf.net).toBe(2.5);
	});

	it("counts packaging once per unit for every planned product", () => {
		const rows = calc({
			flavors: Object.fromEntries([
				flavor("a", [{ ing: "leaf", q: 1 }]),
				flavor("b", [{ ing: "leaf", q: 1 }], { order: 2 }),
			]),
			ings: {
				leaf: { name: "Leaf", sup: "farm", unit: "kg", price: 1, onHand: 0 },
				box: {
					name: "Box",
					sup: "pack",
					kind: "pack",
					per: 1,
					unit: "ea",
					price: 0.5,
					onHand: 0,
				},
			},
			plan: { bottles: { a: 3, b: 2 } },
			cfg: cfg(),
			pos: {},
		});
		expect(rows.box.need).toBe(5);
		expect(rows.box.by).toEqual({ a: 3, b: 2 });
	});

	it("applies ingredient overage and packaging spare, then ceils ea", () => {
		const rows = calc({
			flavors: Object.fromEntries([
				flavor("tea", [{ ing: "leaf", q: 1.1 }]),
			]),
			ings: {
				leaf: { name: "Leaf", sup: "farm", unit: "kg", price: 2, onHand: 0 },
				box: {
					name: "Box",
					sup: "pack",
					kind: "pack",
					per: 1,
					unit: "ea",
					price: 1,
					onHand: 0,
				},
			},
			plan: { bottles: { tea: 3 } },
			cfg: cfg({ overage: 10, packOver: 5 }),
			pos: {},
		});
		expect(rows.leaf.gross).toBeCloseTo(3.63);
		expect(rows.leaf.net).toBeCloseTo(3.63);
		expect(rows.box.gross).toBe(4);
		expect(rows.box.net).toBe(4);
	});

	it("nets to order after on hand and open PO quantity", () => {
		const po: OpsPo = {
			num: "PO-261229-FRM",
			sup: "farm",
			supName: "Farm",
			to: [],
			cc: [],
			date: "2026-12-29",
			created: 1,
			status: "sent",
			lines: [{ ing: "leaf", lbs: 1, unit: "kg", price: 2 }],
			approvals: {},
			plan: [],
			ship: {},
			log: [],
		};
		const rows = calc({
			flavors: Object.fromEntries([
				flavor("tea", [{ ing: "leaf", q: 1 }]),
			]),
			ings: {
				leaf: { name: "Leaf", sup: "farm", unit: "kg", price: 2, onHand: 4 },
			},
			plan: { bottles: { tea: 10 } },
			cfg: cfg(),
			pos: { "po-1": po },
		});
		expect(rows.leaf.gross).toBe(10);
		expect(rows.leaf.onHand).toBe(4);
		expect(rows.leaf.ordered).toBe(1);
		expect(rows.leaf.net).toBe(5);
	});

	it("skips co-packer billed items when grouping purchase orders", () => {
		const rows = calc({
			flavors: Object.fromEntries([
				flavor("tea", [{ ing: "leaf", q: 1 }]),
			]),
			ings: {
				leaf: { name: "Leaf", sup: "farm", unit: "kg", price: 2, onHand: 0 },
				fill: {
					name: "Fill",
					sup: "copack",
					kind: "pack",
					per: 1,
					unit: "ea",
					price: 3,
					onHand: 0,
					po: false,
				},
			},
			plan: { bottles: { tea: 4 } },
			cfg: cfg({ overage: 10, packOver: 20 }),
			pos: {},
		});
		expect(rows.fill.noPO).toBe(true);
		expect(rows.fill.gross).toBe(4);
		expect(rows.fill.onHand).toBe(0);
		expect(bySup(rows).copack).toBeUndefined();
		expect(bySup(rows).farm?.[0].ing).toBe("leaf");
	});
});

describe("purchase orders", () => {
	const supplier: OpsSupplier = {
		name: "Farm",
		code: "FRM",
		emails: ["farm@vendor.test"],
		city: "Austin",
		lat: 30,
		lng: -97,
	};

	it("numbers POs as PO-YYMMDD-CODE and uniquifies with -2", () => {
		expect(
			nextPoNumber({}, supplier, "farm", "2026-12-29"),
		).toBe("PO-261229-FRM");
		expect(
			nextPoNumber(
				{
					a: {
						num: "PO-261229-FRM",
					} as OpsPo,
				},
				supplier,
				"farm",
				"2026-12-29",
			),
		).toBe("PO-261229-FRM-2");
	});

	it("creates one draft PO per vendor and skips items with no vendor", () => {
		const rows = calc({
			flavors: Object.fromEntries([
				flavor("tea", [
					{ ing: "leaf", q: 1 },
					{ ing: "sugar", q: 0.1 },
				]),
			]),
			ings: {
				leaf: { name: "Leaf", sup: "farm", unit: "kg", price: 2, onHand: 0 },
				sugar: { name: "Sugar", sup: "", unit: "kg", price: 1, onHand: 0 },
			},
			plan: { bottles: { tea: 2 } },
			cfg: cfg(),
			pos: {},
		});
		const built = buildPurchaseOrders({
			rows,
			sups: { farm: supplier },
			ings: {
				leaf: { name: "Leaf", sup: "farm", unit: "kg", price: 2, onHand: 0 },
				sugar: { name: "Sugar", sup: "", unit: "kg", price: 1, onHand: 0 },
			},
			flavors: Object.fromEntries([
				flavor("tea", [
					{ ing: "leaf", q: 1 },
					{ ing: "sugar", q: 0.1 },
				]),
			]),
			plan: { bottles: { tea: 2 } },
			cfg: cfg(),
			existing: {},
			date: "2026-12-29",
		});
		expect(Object.keys(built.created)).toEqual(["po-261229-frm"]);
		expect(built.created["po-261229-frm"].to).toEqual(["farm@vendor.test"]);
		expect(built.skipped.map((line) => line.ing)).toEqual(["sugar"]);
	});

	it("requires both approver emails before a PO is approved", () => {
		const po = buildPurchaseOrders({
			rows: {
				leaf: {
					need: 2,
					by: { tea: 2 },
					pack: false,
					unit: "kg",
					noPO: false,
					gross: 2,
					onHand: 0,
					ordered: 0,
					net: 2,
					sup: "farm",
					price: 2,
					cost: 4,
					useCost: 4,
				},
			},
			sups: { farm: supplier },
			ings: {
				leaf: { name: "Leaf", sup: "farm", unit: "kg", price: 2, onHand: 0 },
			},
			flavors: Object.fromEntries([flavor("tea", [{ ing: "leaf", q: 1 }])]),
			plan: { bottles: { tea: 2 } },
			cfg: cfg(),
			existing: {},
			date: "2026-12-29",
		}).created["po-261229-frm"];
		const first = signPo(po, cfg(), "ada@store.test", "u1");
		expect(first.status).toBe("draft");
		expect(first.approvals.a?.name).toBe("Ada");
		const stranger = signPo(first, cfg(), "other@store.test", "u3");
		expect(stranger.status).toBe("draft");
		expect(stranger.approvals.b).toBeUndefined();
		const both = signPo(first, cfg(), "bea@store.test", "u2");
		expect(both.status).toBe("approved");
		expect(unsignPo(both, cfg(), "ada@store.test").status).toBe("draft");
	});

	it("resets sign-off when To, Cc, or note change after approval", () => {
		const approved: OpsPo = {
			num: "PO-261229-FRM",
			sup: "farm",
			supName: "Farm",
			to: ["farm@vendor.test"],
			cc: [],
			date: "2026-12-29",
			created: 1,
			status: "approved",
			lines: [{ ing: "leaf", lbs: 2, unit: "kg", price: 2 }],
			approvals: {
				a: { at: 1, uid: "u1", name: "Ada" },
				b: { at: 2, uid: "u2", name: "Bea" },
			},
			plan: [],
			ship: {},
			log: [],
		};
		const edited = applyPoFieldEdit(approved, "note", "Need by Friday");
		expect(edited.status).toBe("draft");
		expect(edited.approvals).toEqual({});
		expect(applyPoFieldEdit(approved, "invoice", 12).status).toBe("approved");
	});

	it("receives a PO by adding line qty to on-hand and writing a planner ledger row", () => {
		const po: OpsPo = {
			num: "PO-261229-FRM",
			sup: "farm",
			supName: "Farm",
			to: [],
			cc: [],
			date: "2026-12-29",
			created: 1,
			status: "shipped",
			lines: [{ ing: "leaf", lbs: 2.5, unit: "kg", price: 4 }],
			approvals: {},
			plan: [],
			ship: {},
			log: [],
			invoice: "",
		};
		const result = receivePo(po, {
			leaf: { name: "Leaf", sup: "farm", unit: "kg", price: 4, onHand: 1 },
		});
		expect(result.ings.leaf.onHand).toBe(3.5);
		expect(result.po.status).toBe("received");
		expect(result.ledger).toMatchObject({
			sup: "farm",
			ref: "PO-261229-FRM",
			amount: 10,
			kind: "planner",
		});
	});
});

describe("Shopify import and sales plan", () => {
	it("turns active variants into items and 1:1 recipes, keeping local edits", () => {
		const merged = mergeShopifyImport({
			variants: [
				{
					id: "gid://shopify/ProductVariant/11",
					productId: "gid://shopify/Product/1",
					title: "Default Title",
					sku: "TEA",
					inventoryQuantity: 8,
					productTitle: "Tea",
					vendor: "Farm Co",
					status: "ACTIVE",
					unitCost: 3,
				},
				{
					id: "gid://shopify/ProductVariant/12",
					productId: "gid://shopify/Product/1",
					title: "Large",
					sku: "TEA-L",
					inventoryQuantity: 1,
					productTitle: "Tea",
					vendor: "Farm Co",
					status: "DRAFT",
					unitCost: 4,
				},
			],
			ings: {
				v11: {
					name: "Old tea",
					sup: "local",
					unit: "box",
					price: 9,
					priceSrc: "Edited by hand",
					onHand: 1,
				},
			},
			flavors: {},
			sups: {},
			cfg: defaultConfig(),
			shopName: "Northwind",
			currency: "CAD",
		});
		expect(merged.imported).toBe(1);
		expect(merged.cfg.brand).toBe("Northwind");
		expect(merged.cfg.currency).toBe("CAD");
		expect(merged.ings.v11).toMatchObject({
			name: "Tea",
			sup: "local",
			unit: "box",
			price: 9,
			onHand: 8,
			shopifyVariantId: "gid://shopify/ProductVariant/11",
			shopifyProductId: "gid://shopify/Product/1",
		});
		expect(merged.flavors.v11.recipe).toEqual([{ ing: "v11", q: 1 }]);
		expect(merged.sups["s-farm-co"]?.name).toBe("Farm Co");
		expect(merged.ings.v12).toBeUndefined();
	});

	it("sets the plan from last 30 days of non-cancelled, non-test orders", () => {
		const plan = applySalesPlan(
			{
				v11: {
					name: "Tea",
					sku: "TEA",
					order: 1,
					active: true,
					recipe: [{ ing: "v11", q: 1 }],
				},
				v99: {
					name: "Other",
					sku: "OTH",
					order: 2,
					active: true,
					recipe: [{ ing: "v99", q: 1 }],
				},
			},
			[
				{
					cancelledAt: null,
					test: false,
					variantId: "gid://shopify/ProductVariant/11",
					quantity: 3,
				},
				{
					cancelledAt: "2026-12-01",
					test: false,
					variantId: "gid://shopify/ProductVariant/11",
					quantity: 9,
				},
				{
					cancelledAt: null,
					test: true,
					variantId: "gid://shopify/ProductVariant/11",
					quantity: 4,
				},
				{
					cancelledAt: null,
					test: false,
					variantId: "gid://shopify/ProductVariant/11",
					quantity: 2,
				},
			],
		);
		expect(plan.bottles).toEqual({ v11: 5, v99: 0 });
	});

	it("drops saved Shopify catalog rows when the workspace has no shop", () => {
		const local = localOperationsCatalog({
			ings: {
				leaf: { name: "Leaf", sup: "farm", unit: "kg", price: 2, onHand: 4 },
				v11: {
					name: "Tea",
					sup: "s-farm-co",
					onHand: 8,
				},
			},
			flavors: {
				leaf: {
					name: "Leaf",
					sku: "",
					order: 1,
					active: true,
					recipe: [{ ing: "leaf", q: 1 }],
				},
				v11: {
					name: "Tea",
					sku: "TEA",
					order: 2,
					active: true,
					recipe: [{ ing: "v11", q: 1 }],
				},
			},
			sups: {
				farm: {
					name: "Farm",
					code: "FRM",
					emails: [],
					city: "",
					lat: "",
					lng: "",
				},
				"s-farm-co": {
					name: "Farm Co",
					code: "FAR",
					emails: [],
					city: "",
					lat: "",
					lng: "",
				},
			},
			pos: {},
		});
		expect(Object.keys(local.ings)).toEqual(["leaf"]);
		expect(Object.keys(local.flavors)).toEqual(["leaf"]);
		expect(Object.keys(local.sups)).toEqual(["farm"]);
	});

	it("rebuilds inventory from the live shop and drops stale saved variants", () => {
		const live = catalogFromShopify({
			variants: [
				{
					id: "gid://shopify/ProductVariant/11",
					productId: "gid://shopify/Product/1",
					title: "Default Title",
					sku: "TEA",
					inventoryQuantity: 12,
					productTitle: "Tea",
					vendor: "Farm Co",
					status: "ACTIVE",
					unitCost: 3,
				},
			],
			ings: {
				v11: {
					name: "Old tea",
					sup: "local",
					unit: "box",
					price: 9,
					onHand: 1,
					shopifyVariantId: "gid://shopify/ProductVariant/11",
				},
				v99: {
					name: "Other shop item",
					sup: "s-other",
					onHand: 4,
					shopifyVariantId: "gid://shopify/ProductVariant/99",
				},
			},
			flavors: {},
			sups: {},
			cfg: defaultConfig(),
			pos: {},
			shopName: "Nooly",
			currency: "USD",
		});
		expect(live.ings.v11).toMatchObject({
			name: "Tea",
			unit: "box",
			price: 9,
			onHand: 12,
		});
		expect(live.ings.v99).toBeUndefined();
		expect(live.flavors.v11.recipe).toEqual([{ ing: "v11", q: 1 }]);
	});
});
