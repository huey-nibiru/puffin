import { defaultConfig, defaultNav, MODS, PRESETS } from "./constants";
import { today } from "./dates";
import { qtyU, usd } from "./format";
import type {
	OpsCalcRow,
	OpsConfig,
	OpsFlavor,
	OpsIngredient,
	OpsNavItem,
	OpsPlan,
	OpsPo,
	OpsPoDraftLine,
	OpsSupplier,
	OpsView,
	SalesLine,
	ShopifyVariantImport,
} from "./types";

export function clone<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

export function navList(cfg: OpsConfig): OpsNavItem[] {
	const list = (cfg.nav || []).filter((item) => MODS[item.v]);
	for (const view of Object.keys(MODS) as OpsView[]) {
		if (!list.some((item) => item.v === view)) {
			list.push({ v: view, label: MODS[view], on: view !== "spend" });
		}
	}
	return list;
}

export function navLabel(cfg: OpsConfig, view: OpsView): string {
	return navList(cfg).find((item) => item.v === view)?.label || MODS[view];
}

export function applyPreset(cfg: OpsConfig, preset: string): OpsConfig {
	const entry = PRESETS[preset];
	if (!entry) return cfg;
	const [, names] = entry;
	return {
		...cfg,
		nav: (Object.keys(MODS) as OpsView[]).map((v) => ({
			v,
			label: names[v] || MODS[v],
			on: v !== "spend",
		})),
	};
}

export function flavorList(
	flavors: Record<string, OpsFlavor>,
): Array<[string, OpsFlavor]> {
	return Object.entries(flavors).sort(
		(a, b) =>
			((a[1]?.order || 99) - (b[1]?.order || 99) ||
				(a[1]?.name || "").localeCompare(b[1]?.name || "")),
	);
}

export function bottles(plan: OpsPlan, id: string): number {
	return +plan.bottles?.[id] || 0;
}

export function priceOf(
	ings: Record<string, OpsIngredient>,
	id: string,
): number {
	return +(ings[id]?.price || 0);
}

export function isPack(
	ings: Record<string, OpsIngredient>,
	id: string,
): boolean {
	return ings[id]?.kind === "pack";
}

export function unitOf(
	ings: Record<string, OpsIngredient>,
	id: string,
): string {
	return ings[id]?.unit || "ea";
}

export function noPO(ings: Record<string, OpsIngredient>, id: string): boolean {
	return ings[id]?.po === false;
}

export function packs(
	ings: Record<string, OpsIngredient>,
): Array<[string, OpsIngredient]> {
	return Object.entries(ings)
		.filter(([, item]) => item.kind === "pack")
		.sort((a, b) => (a[1].ord || 9) - (b[1].ord || 9));
}

export function overageOf(
	ings: Record<string, OpsIngredient>,
	cfg: OpsConfig,
	id: string,
): number {
	if (noPO(ings, id)) return 1;
	const pct = isPack(ings, id) ? cfg.packOver : cfg.overage;
	return 1 + (+pct || 0) / 100;
}

export function openPoQty(pos: Record<string, OpsPo>, ing: string): number {
	return Object.values(pos)
		.filter((po) => !["received", "cancelled"].includes(po.status))
		.reduce(
			(sum, po) =>
				sum +
				po.lines
					.filter((line) => line.ing === ing)
					.reduce((inner, line) => inner + line.lbs, 0),
			0,
		);
}

export function calc(input: {
	flavors: Record<string, OpsFlavor>;
	ings: Record<string, OpsIngredient>;
	plan: OpsPlan;
	cfg: OpsConfig;
	pos: Record<string, OpsPo>;
}): Record<string, OpsCalcRow> {
	const rows: Record<string, OpsCalcRow> = {};
	for (const [fid, flavor] of flavorList(input.flavors)) {
		if (flavor.active === false) continue;
		const units = bottles(input.plan, fid);
		if (!units) continue;
		for (const line of flavor.recipe || []) {
			const row = (rows[line.ing] ??= emptyCalcRow());
			const need = units * (+line.q || 0);
			row.need += need;
			row.by[fid] = (row.by[fid] || 0) + need;
		}
		for (const [pid, pack] of packs(input.ings)) {
			const row = (rows[pid] ??= emptyCalcRow());
			const need = units * (+(pack.per || 1));
			row.need += need;
			row.by[fid] = (row.by[fid] || 0) + need;
		}
	}
	for (const [id, row] of Object.entries(rows)) {
		row.pack = isPack(input.ings, id);
		row.unit = unitOf(input.ings, id);
		row.noPO = noPO(input.ings, id);
		row.gross = row.need * overageOf(input.ings, input.cfg, id);
		row.onHand = row.noPO ? 0 : +(input.ings[id]?.onHand || 0);
		row.ordered = openPoQty(input.pos, id);
		row.net = Math.max(0, row.gross - row.onHand - row.ordered);
		if (row.unit === "ea") {
			row.gross = Math.ceil(row.gross);
			row.net = Math.ceil(row.net);
		}
		row.sup = input.ings[id]?.sup || "";
		row.price = priceOf(input.ings, id);
		row.cost = row.net * row.price;
		row.useCost = row.gross * row.price;
	}
	return rows;
}

function emptyCalcRow(): OpsCalcRow {
	return {
		need: 0,
		by: {},
		pack: false,
		unit: "ea",
		noPO: false,
		gross: 0,
		onHand: 0,
		ordered: 0,
		net: 0,
		sup: "",
		price: 0,
		cost: 0,
		useCost: 0,
	};
}

export function bySup(
	rows: Record<string, OpsCalcRow>,
): Record<string, OpsPoDraftLine[]> {
	const groups: Record<string, OpsPoDraftLine[]> = {};
	for (const [id, row] of Object.entries(rows)) {
		if (row.net <= 0 || row.noPO) continue;
		const key = row.sup || "_none";
		(groups[key] ??= []).push({
			ing: id,
			lbs: row.net,
			price: row.price,
			unit: row.unit,
			by: row.by,
		});
	}
	return groups;
}

export function packCost(
	ings: Record<string, OpsIngredient>,
	cfg: OpsConfig,
): number {
	return packs(ings).reduce(
		(sum, [id, pack]) =>
			sum + (+(pack.per || 1)) * priceOf(ings, id) * overageOf(ings, cfg, id),
		0,
	);
}

export function flavorCost(
	flavor: OpsFlavor,
	ings: Record<string, OpsIngredient>,
	cfg: OpsConfig,
): number {
	return (
		(flavor.recipe || []).reduce(
			(sum, line) => sum + (+line.q || 0) * priceOf(ings, line.ing),
			0,
		) * (1 + (+cfg.overage || 0) / 100)
	);
}

export function fullCost(
	flavor: OpsFlavor,
	ings: Record<string, OpsIngredient>,
	cfg: OpsConfig,
): number {
	return flavorCost(flavor, ings, cfg) + packCost(ings, cfg);
}

export function poTotal(po: OpsPo): number {
	return po.lines.reduce(
		(sum, line) => sum + line.lbs * (+line.price || 0),
		0,
	);
}

export function approverKey(
	cfg: OpsConfig,
	email: string | null | undefined,
): string | null {
	const needle = String(email || "")
		.trim()
		.toLowerCase();
	if (!needle) return null;
	return (
		(cfg.approvers || []).find(
			(approver) => String(approver.email).toLowerCase() === needle,
		)?.key || null
	);
}

export function approvalsOf(po: OpsPo, cfg: OpsConfig) {
	return (cfg.approvers || []).map((approver) => ({
		...approver,
		ok: po.approvals?.[approver.key],
	}));
}

export function allSigned(po: OpsPo, cfg: OpsConfig): boolean {
	return approvalsOf(po, cfg).every((approver) => approver.ok);
}

export function nextPoNumber(
	existing: Record<string, OpsPo>,
	supplier: OpsSupplier | undefined,
	supplierId: string,
	date = today(),
): string {
	const yymmdd = date.slice(2).replace(/-/g, "");
	const code = (supplier?.code || supplierId.slice(0, 3)).toUpperCase();
	let num = `PO-${yymmdd}-${code}`;
	let n = 2;
	while (Object.values(existing).some((po) => po.num === num)) {
		num = `PO-${yymmdd}-${code}-${n++}`;
	}
	return num;
}

export function poLineQty(qty: number, unit: string): number {
	return unit === "ea" ? Math.ceil(qty) : Math.ceil(qty * 100) / 100;
}

export function labelSplit(
	line: OpsPoDraftLine,
	flavors: Record<string, OpsFlavor>,
	ings: Record<string, OpsIngredient>,
	cfg: OpsConfig,
): string | undefined {
	if (line.ing !== "label") return undefined;
	return Object.entries(line.by || {})
		.map(
			([fid, qty]) =>
				`${flavors[fid]?.name || fid} ${Math.round(Math.ceil(qty * overageOf(ings, cfg, "label")))}`,
		)
		.join(", ");
}

export function buildPurchaseOrders(input: {
	rows: Record<string, OpsCalcRow>;
	sups: Record<string, OpsSupplier>;
	ings: Record<string, OpsIngredient>;
	flavors: Record<string, OpsFlavor>;
	plan: OpsPlan;
	cfg: OpsConfig;
	existing: Record<string, OpsPo>;
	date?: string;
}): { created: Record<string, OpsPo>; skipped: OpsPoDraftLine[] } {
	const groups = bySup(input.rows);
	const skipped = groups._none || [];
	delete groups._none;
	const date = input.date || today();
	const created: Record<string, OpsPo> = {};
	const existing = { ...input.existing };
	const plan = flavorList(input.flavors)
		.filter(([id]) => bottles(input.plan, id))
		.map(([id, flavor]) => ({
			flavor: flavor.name,
			bottles: bottles(input.plan, id),
		}));
	for (const [sid, lines] of Object.entries(groups)) {
		const supplier = input.sups[sid];
		const num = nextPoNumber(existing, supplier, sid, date);
		const id = num.toLowerCase();
		const po: OpsPo = {
			num,
			sup: sid,
			supName: supplier?.name || sid,
			to: (supplier?.emails || []).slice(0, 1),
			cc: [],
			date,
			created: Date.now(),
			status: "draft",
			lines: lines.map((line) => ({
				ing: line.ing,
				lbs: poLineQty(line.lbs, line.unit || "ea"),
				unit: line.unit || "ea",
				price: +line.price || 0,
				...(labelSplit(line, input.flavors, input.ings, input.cfg)
					? {
							split: labelSplit(
								line,
								input.flavors,
								input.ings,
								input.cfg,
							),
						}
					: {}),
			})),
			approvals: {},
			plan,
			ship: {},
			log: [{ ts: Date.now(), text: "PO created from production plan" }],
		};
		created[id] = po;
		existing[id] = po;
	}
	return { created, skipped };
}

export function applyPoFieldEdit(
	po: OpsPo,
	field: "to" | "cc" | "note" | "invoice",
	value: string | number | string[],
): OpsPo {
	const next = clone(po);
	if (field === "note") next.note = String(value);
	else if (field === "invoice") next.invoice = +value || "";
	else next[field] = Array.isArray(value) ? value : [];
	if (field !== "invoice" && next.status === "approved") {
		next.approvals = {};
		next.status = "draft";
		next.log = [
			...(next.log || []),
			{ ts: Date.now(), text: "Edited, sign-off reset" },
		];
	}
	return next;
}

export function signPo(
	po: OpsPo,
	cfg: OpsConfig,
	email: string,
	uid: string,
): OpsPo {
	const key = approverKey(cfg, email);
	if (!key || po.status !== "draft") return po;
	const who = (cfg.approvers || []).find((approver) => approver.key === key);
	if (!who) return po;
	const next = clone(po);
	next.approvals = {
		...(next.approvals || {}),
		[key]: { at: Date.now(), uid, name: who.name },
	};
	next.log = [...(next.log || []), { ts: Date.now(), text: `${who.name} approved` }];
	if (allSigned(next, cfg)) {
		next.status = "approved";
		next.log.push({ ts: Date.now(), text: "Both sign-offs in, ready to email" });
	}
	return next;
}

export function unsignPo(po: OpsPo, cfg: OpsConfig, email: string): OpsPo {
	const key = approverKey(cfg, email);
	if (!key || !po.approvals?.[key]) return po;
	const next = clone(po);
	delete next.approvals[key];
	if (next.status === "approved") next.status = "draft";
	next.log = [...(next.log || []), { ts: Date.now(), text: "Approval withdrawn" }];
	return next;
}

export function receivePo(
	po: OpsPo,
	ings: Record<string, OpsIngredient>,
	invoice?: number | "",
): {
	po: OpsPo;
	ings: Record<string, OpsIngredient>;
	ledger: {
		date: string;
		sup: string;
		ref: string;
		desc: string;
		amount: number;
		kind: "planner";
	};
} {
	const nextIngs = clone(ings);
	for (const line of po.lines) {
		const item = nextIngs[line.ing];
		if (!item) continue;
		item.onHand = Math.round(((+(item.onHand || 0)) + line.lbs) * 100) / 100;
	}
	const next = clone(po);
	next.status = "received";
	next.receivedAt = today();
	next.log = [
		...(next.log || []),
		{ ts: Date.now(), text: "Received; stock updated and added to the ledger" },
	];
	const invoiceAmount = invoice ?? po.invoice;
	const amount =
		+(invoiceAmount || 0) || Math.round(poTotal(po) * 100) / 100;
	return {
		po: next,
		ings: nextIngs,
		ledger: {
			date: today(),
			sup: po.sup,
			ref: po.num,
			desc: "Received through the planner",
			amount,
			kind: "planner",
		},
	};
}

export function mailSubject(po: OpsPo, brand: string): string {
	return `${po.num} · Purchase order from ${brand}`;
}

export function mailBody(input: {
	po: OpsPo;
	cfg: OpsConfig;
	supplier?: OpsSupplier;
	ings: Record<string, OpsIngredient>;
}): string {
	const { po, cfg, supplier, ings } = input;
	const signed = approvalsOf(po, cfg)
		.filter((approver) => approver.ok)
		.map((approver) => approver.name)
		.join(" and ");
	const lines = po.lines
		.map((line) => {
			const name = ings[line.ing]?.name || line.ing;
			const qty = qtyU(line.lbs, line.unit || "ea");
			const price = line.price
				? ` @ ${usd(line.price, cfg.currency)} = ${usd(line.lbs * line.price, cfg.currency)}`
				: "";
			return `- ${name}: ${qty}${price}`;
		})
		.join("\n");
	const total = poTotal(po)
		? `\nEstimated PO total: ${usd(poTotal(po), cfg.currency)} (at our last invoiced price; please confirm current pricing and freight)\n`
		: "";
	const note = po.note ? `\nNotes: ${po.note}\n` : "";
	return `Hello ${supplier?.name || po.supName},

Please accept the purchase order below from ${cfg.brand}.

PO number: ${po.num}
PO date: ${po.date}
Ship to: ${cfg.shipName}
${cfg.shipAddr}

${lines}
${total}${note}
Approved by: ${signed}

Please reply to this email to confirm quantities, pricing and your expected ship date, then send the carrier and tracking number once it ships. Please keep ${po.num} in the subject line.

Thank you,
${cfg.sender}`;
}

export function vendorIdFromName(vendor: string): string {
	return `s-${vendor.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

export function variantItemId(gid: string): string {
	return `v${gid.split("/").pop()}`;
}

export function mergeShopifyImport(input: {
	variants: ShopifyVariantImport[];
	ings: Record<string, OpsIngredient>;
	flavors: Record<string, OpsFlavor>;
	sups: Record<string, OpsSupplier>;
	cfg: OpsConfig;
	shopName?: string;
	currency?: string;
}): {
	ings: Record<string, OpsIngredient>;
	flavors: Record<string, OpsFlavor>;
	sups: Record<string, OpsSupplier>;
	cfg: OpsConfig;
	imported: number;
} {
	const ings = clone(input.ings);
	const flavors = clone(input.flavors);
	const sups = clone(input.sups);
	const cfg = clone(input.cfg);
	if (input.shopName && cfg.brand === defaultConfig().brand) {
		cfg.brand = input.shopName;
	}
	if (input.currency) cfg.currency = input.currency;
	const active = input.variants.filter((row) => row.status === "ACTIVE");
	let order = 0;
	for (const variant of active) {
		const id = variantItemId(variant.id);
		const name =
			variant.productTitle +
			(variant.title === "Default Title" ? "" : ` · ${variant.title}`);
		const vendor = variant.vendor || "Unassigned";
		const sid = vendorIdFromName(vendor);
		if (!sups[sid]) {
			sups[sid] = {
				name: vendor,
				code: vendor.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase(),
				emails: [],
				city: "",
				lat: "",
				lng: "",
			};
		}
		const old = ings[id];
		ings[id] = {
			...(old || {
				sup: sid,
				unit: "ea",
				price: +variant.unitCost || 0,
				priceSrc: "Shopify unit cost",
			}),
			name,
			onHand: Math.max(0, variant.inventoryQuantity || 0),
			shopifyVariantId: variant.id,
			shopifyProductId: variant.productId || old?.shopifyProductId,
		};
		if (!flavors[id]) {
			flavors[id] = {
				name,
				sku: variant.sku || "",
				order: ++order,
				active: true,
				recipe: [{ ing: id, q: 1 }],
			};
		}
	}
	return { ings, flavors, sups, cfg, imported: active.length };
}

export function isShopifyIngredient(
	item: OpsIngredient | undefined,
	id?: string,
): boolean {
	return Boolean(item?.shopifyVariantId) || Boolean(id && /^v\d+$/.test(id));
}

function referencedSupplierIds(
	ings: Record<string, OpsIngredient>,
	pos: Record<string, { sup?: string }>,
): Set<string> {
	const ids = new Set<string>();
	for (const item of Object.values(ings)) {
		if (item.sup) ids.add(item.sup);
	}
	for (const po of Object.values(pos)) {
		if (po.sup) ids.add(po.sup);
	}
	return ids;
}

function keepReferencedSuppliers(
	sups: Record<string, OpsSupplier>,
	ings: Record<string, OpsIngredient>,
	pos: Record<string, { sup?: string }>,
): Record<string, OpsSupplier> {
	const keep = referencedSupplierIds(ings, pos);
	const next: Record<string, OpsSupplier> = {};
	for (const [id, supplier] of Object.entries(sups)) {
		if (keep.has(id)) next[id] = supplier;
	}
	return next;
}

function keepFlavorsForItems(
	flavors: Record<string, OpsFlavor>,
	ings: Record<string, OpsIngredient>,
): Record<string, OpsFlavor> {
	const next: Record<string, OpsFlavor> = {};
	for (const [id, flavor] of Object.entries(flavors)) {
		const recipe = flavor.recipe || [];
		if (recipe.length && recipe.every((line) => ings[line.ing])) {
			next[id] = flavor;
		}
	}
	return next;
}

/** Drop Shopify catalog rows that were saved locally. Live reads replace them. */
export function localOperationsCatalog(input: {
	ings: Record<string, OpsIngredient>;
	flavors: Record<string, OpsFlavor>;
	sups: Record<string, OpsSupplier>;
	pos: Record<string, { sup?: string }>;
}): {
	ings: Record<string, OpsIngredient>;
	flavors: Record<string, OpsFlavor>;
	sups: Record<string, OpsSupplier>;
} {
	const ings: Record<string, OpsIngredient> = {};
	for (const [id, item] of Object.entries(input.ings)) {
		if (!isShopifyIngredient(item, id)) ings[id] = item;
	}
	const flavors = keepFlavorsForItems(input.flavors, ings);
	return {
		ings,
		flavors,
		sups: keepReferencedSuppliers(input.sups, ings, input.pos),
	};
}

/** Build the operations catalog from the connected shop, keeping local edits. */
export function catalogFromShopify(input: {
	variants: ShopifyVariantImport[];
	ings: Record<string, OpsIngredient>;
	flavors: Record<string, OpsFlavor>;
	sups: Record<string, OpsSupplier>;
	cfg: OpsConfig;
	pos: Record<string, { sup?: string }>;
	shopName?: string;
	currency?: string;
}): {
	ings: Record<string, OpsIngredient>;
	flavors: Record<string, OpsFlavor>;
	sups: Record<string, OpsSupplier>;
	cfg: OpsConfig;
	imported: number;
} {
	const merged = mergeShopifyImport(input);
	const liveIds = new Set(
		input.variants
			.filter((row) => row.status === "ACTIVE")
			.map((row) => variantItemId(row.id)),
	);
	const ings: Record<string, OpsIngredient> = {};
	for (const [id, item] of Object.entries(merged.ings)) {
		if (!isShopifyIngredient(item, id) || liveIds.has(id)) ings[id] = item;
	}
	const flavors = keepFlavorsForItems(merged.flavors, ings);
	return {
		ings,
		flavors,
		sups: keepReferencedSuppliers(merged.sups, ings, input.pos),
		cfg: merged.cfg,
		imported: merged.imported,
	};
}

export function applySalesPlan(
	flavors: Record<string, OpsFlavor>,
	lines: SalesLine[],
): OpsPlan {
	const sales: Record<string, number> = {};
	for (const line of lines) {
		if (line.cancelledAt || line.test || !line.variantId) continue;
		const id = variantItemId(line.variantId);
		sales[id] = (sales[id] || 0) + line.quantity;
	}
	const bottles: Record<string, number> = {};
	for (const id of Object.keys(flavors)) {
		bottles[id] = sales[id] || 0;
	}
	return { bottles };
}

export function mergeConfig(raw: Partial<OpsConfig> | null | undefined): OpsConfig {
	const base = defaultConfig();
	if (!raw) return base;
	return {
		...base,
		...raw,
		hide: { ...base.hide, ...(raw.hide || {}) },
		approvers:
			raw.approvers && raw.approvers.length
				? raw.approvers
				: base.approvers,
		nav: raw.nav && raw.nav.length ? raw.nav : defaultNav(),
	};
}
