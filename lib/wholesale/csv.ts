import { csvCustomerId, emptyCustomer, mergeShopifyFields } from "./rules";
import { today } from "./dates";
import type { WholesaleCustomer } from "./types";

export function parseCsv(text: string): Record<string, string>[] {
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = "";
	let quoted = false;
	const src = text.replace(/^\uFEFF/, "");
	for (let i = 0; i < src.length; i++) {
		const ch = src[i];
		if (quoted) {
			if (ch === '"') {
				if (src[i + 1] === '"') {
					cell += '"';
					i++;
				} else {
					quoted = false;
				}
			} else {
				cell += ch;
			}
			continue;
		}
		if (ch === '"') {
			quoted = true;
			continue;
		}
		if (ch === ",") {
			row.push(cell);
			cell = "";
			continue;
		}
		if (ch === "\n" || ch === "\r") {
			if (ch === "\r" && src[i + 1] === "\n") i++;
			row.push(cell);
			cell = "";
			if (row.some((v) => v !== "")) rows.push(row);
			row = [];
			continue;
		}
		cell += ch;
	}
	if (cell || row.length) {
		row.push(cell);
		if (row.some((v) => v !== "")) rows.push(row);
	}
	if (!rows.length) return [];
	const headers = rows[0].map((h) => h.trim());
	return rows.slice(1).map((values) => {
		const rec: Record<string, string> = {};
		headers.forEach((h, i) => {
			rec[h] = values[i] ?? "";
		});
		return rec;
	});
}

function first(row: Record<string, string>, ...keys: string[]): string {
	for (const key of keys) {
		const value = row[key];
		if (value) return value;
	}
	return "";
}

export function mergeShopifyCsv(
	text: string,
	existing: WholesaleCustomer[],
): WholesaleCustomer[] {
	const rows = parseCsv(text);
	const byId = new Map(existing.map((r) => [r.id, r]));
	const byEmail = new Map(
		existing.filter((r) => r.email).map((r) => [r.email.toLowerCase(), r]),
	);
	const up = new Map<string, WholesaleCustomer>();

	for (const d of rows) {
		const email = first(d, "Email").toLowerCase();
		if (!email) continue;
		if ("Financial Status" in d && !d.Total) continue;
		const id = csvCustomerId(email);
		const old =
			up.get(id) || byId.get(id) || byEmail.get(email) || emptyCustomer(email);
		const orderExport = "Financial Status" in d;
		const orderName = d.Name || "";
		const prevIds = old.orderIds || [];
		const nextIds = orderExport
			? [...new Set([...prevIds, orderName].filter(Boolean))].slice(-200)
			: old.orderIds;
		const spent = orderExport
			? prevIds.includes(orderName)
				? old.spent || 0
				: (old.spent || 0) + (Number(d.Total) || 0)
			: Number(first(d, "Total Spent")) || old.spent || 0;
		const merged = mergeShopifyFields(old.id ? old : null, {
			email,
			company: first(
				d,
				"Default Address Company",
				"Company",
				"Billing Company",
			),
			tags: first(d, "Tags"),
			orders: orderExport
				? nextIds.length
				: Number(first(d, "Total Orders")) || 0,
			orderIds: nextIds,
			spent,
			name:
				first(
					d,
					"Default Address Company",
					"Company",
					"Billing Company",
					"Billing Name",
				) ||
				`${first(d, "First Name")} ${first(d, "Last Name")}`.trim() ||
				email,
			area: first(d, "Default Address City", "Billing City", "City"),
			address: [
				first(d, "Default Address Address1", "Billing Address1"),
				first(d, "Default Address City", "Billing City"),
				first(d, "Default Address Province Code", "Billing Province"),
			]
				.filter(Boolean)
				.join(", "),
			source: "Shopify import",
		});
		merged.id = old.id || id;
		merged.stage = old.stage || "Outreach sent";
		merged.waitingOn = old.waitingOn || "them";
		merged.city = old.city || "Other";
		merged.lastTouch = old.lastTouch || today();
		merged.firstContact = old.firstContact || today();
		merged.source = old.source || "Shopify import";
		if (orderExport || Number(first(d, "Total Orders")) > 0) {
			merged.stage = "Ordering";
			merged.orderedAt = old.orderedAt || "2000-01-01";
		}
		if (old.wholesaleManual) {
			merged.wholesale = old.wholesale;
			merged.wholesaleManual = true;
			merged.wholesaleWhy = old.wholesaleWhy;
		} else {
			merged.wholesale = old.wholesale;
			merged.wholesaleManual = old.wholesaleManual;
			merged.wholesaleWhy = old.wholesaleWhy;
		}
		up.set(id, merged);
	}
	return [...up.values()];
}
