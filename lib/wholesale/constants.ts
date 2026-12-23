export const STAGES = [
	"Outreach sent",
	"Followed up",
	"Interested",
	"Sample sent",
	"Tasting",
	"Ordering",
	"Not now",
	"Declined",
] as const;

export type Stage = (typeof STAGES)[number];

export const SC: Record<Stage, string> = {
	"Outreach sent": "#a3a39e",
	"Followed up": "#60a5fa",
	Interested: "#f59e0b",
	"Sample sent": "#a78bfa",
	Tasting: "#7c3aed",
	Ordering: "#16a34a",
	"Not now": "#78716c",
	Declined: "#e5484d",
};

export const STAG: Record<Stage, string> = {
	"Outreach sent": "",
	"Followed up": "b",
	Interested: "a",
	"Sample sent": "v",
	Tasting: "v",
	Ordering: "g",
	"Not now": "",
	Declined: "r",
};

export const CITIES = [
	"LA",
	"NYC",
	"SF",
	"Orange County",
	"Other",
	"Unverified",
] as const;

export const SSTAT = [
	"Booked",
	"Picked up",
	"In transit",
	"Delivered",
	"Delayed",
	"Check status",
] as const;

export type ShipStatus = (typeof SSTAT)[number];

export const SSC: Record<ShipStatus, string> = {
	Booked: "#a3a39e",
	"Picked up": "#60a5fa",
	"In transit": "#2563eb",
	Delivered: "#16a34a",
	Delayed: "#e5484d",
	"Check status": "#b45309",
};

export const SHTAG: Record<ShipStatus, string> = {
	Booked: "",
	"Picked up": "b",
	"In transit": "b",
	Delivered: "g",
	Delayed: "r",
	"Check status": "a",
};

export const KIND = {
	Warehouse: "#111111",
	Production: "#2563eb",
	"Home base": "#7c3aed",
	Office: "#b45309",
	Other: "#a3a39e",
} as const;

export const SITE_KINDS = Object.keys(KIND) as Array<keyof typeof KIND>;

export const SHIP_MODES = [
	"LTL",
	"FTL",
	"Box truck",
	"Sprinter",
	"Parcel",
	"Own vehicle",
] as const;

export const GOAL = 10;
export const WARM = ["Tasting", "Sample sent", "Interested"] as const;

export const VIEWS = {
	LA: { w: -118.72, e: -117.88, s: 33.7, n: 34.34 },
	SoCal: { w: -119.4, e: -116.6, s: 32.6, n: 34.75 },
	California: { w: -124.6, e: -113.9, s: 32.3, n: 42.2 },
	USA: { w: -125, e: -66.5, s: 24.2, n: 49.6 },
} as const;

export type MapView = keyof typeof VIEWS;
