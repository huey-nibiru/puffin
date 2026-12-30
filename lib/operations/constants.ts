import type { OpsConfig, OpsNavItem, OpsView } from "./types";

export const OPS_VIEWS: OpsView[] = [
	"inv",
	"calc",
	"orders",
	"spend",
	"map",
	"setup",
];

export const MODS: Record<OpsView, string> = {
	inv: "Inventory",
	calc: "Production",
	orders: "Purchase orders",
	map: "Shipments",
	spend: "Spend & pricing",
	setup: "Settings",
};

export const PRESETS: Record<
	string,
	[string, Partial<Record<OpsView, string>>]
> = {
	maker: ["Make our own products", {}],
	resale: ["Resell finished goods", { calc: "Restock planning" }],
	dropship: [
		"Dropship or print on demand",
		{ calc: "Order planning", inv: "Catalog" },
	],
};

export const KPI_LABELS = [
	"Lump sum to order",
	"Cost per unit, all in",
	"Run cost",
	"Items to buy",
	"Units planned",
] as const;

export const PO_STEPS: Array<
	"draft" | "approved" | "sent" | "confirmed" | "shipped" | "received"
> = ["draft", "approved", "sent", "confirmed", "shipped", "received"];

export const PO_LABELS: Record<string, string> = {
	draft: "Needs sign-off",
	approved: "Approved",
	sent: "Sent",
	confirmed: "Confirmed",
	shipped: "Shipped",
	received: "Received",
	cancelled: "Cancelled",
};

export const CARRIERS = [
	"",
	"UPS",
	"FedEx",
	"USPS",
	"DHL",
	"Freight / LTL",
	"Vendor truck",
	"Will call",
] as const;

export function defaultNav(): OpsNavItem[] {
	return (Object.keys(MODS) as OpsView[]).map((v) => ({
		v,
		label: MODS[v],
		on: v !== "spend",
	}));
}

export function defaultConfig(): OpsConfig {
	return {
		brand: "My store",
		accent: "#FFDD04",
		currency: "USD",
		hide: {},
		overage: 0,
		packOver: 0,
		bpp: 0,
		toteKg: 0,
		shipName: "",
		shipAddr: "",
		lat: "",
		lng: "",
		sender: "",
		approvers: [
			{ key: "a", name: "Approver 1", email: "" },
			{ key: "b", name: "Approver 2", email: "" },
		],
		nav: defaultNav(),
	};
}
