import type { ShipStatus, Stage } from "./constants";

export type LogEntry = {
	at: number;
	by: string;
	type: string;
	text: string;
};

export type Checkin = {
	at: number;
	note: string;
	by: string;
	lat?: number;
	lng?: number;
};

export type Place = {
	name: string;
	lat: number;
	lng: number;
	ref: string;
};

export type WholesaleCustomer = {
	id: string;
	email: string;
	name: string;
	company: string;
	tags: string;
	orders: number;
	orderIds: string[];
	spent: number;
	stage: Stage | string;
	waitingOn: "them" | "us" | string;
	owner: string;
	city: string;
	area: string;
	address: string;
	lat: number | null;
	lng: number | null;
	approx: boolean;
	nextStep: string;
	notes: string;
	lastTouch: string;
	firstContact: string;
	source: string;
	orderedAt: string;
	updatedAt: string;
	updatedBy: string;
	thread: string;
	log: LogEntry[];
	verified: boolean | null;
	wholesale: boolean | null;
	wholesaleManual: boolean;
	wholesaleWhy: string;
	shopifyCustomerId: string | null;
};

export type WholesaleShipment = {
	id: string;
	from: Place | null;
	to: Place | null;
	carrier: string;
	mode: string;
	ref: string;
	pallets: string;
	contents: string;
	pickupAt: number | null;
	etaAt: number | null;
	deliveredAt: number | null;
	status: ShipStatus | string;
	trackUrl: string;
	notes: string;
	checkins: Checkin[];
	updatedBy: string;
	updatedAt: number;
};

export type WholesaleSite = {
	id: string;
	name: string;
	short: string;
	kind: string;
	contact: string;
	address: string;
	lat: number | null;
	lng: number | null;
	approx: boolean;
	updatedBy: string;
	updatedAt: number;
};

export type WholesaleSyncState = {
	lastSyncedAt: string | null;
	lastError: string | null;
	status: string;
	shopConnected: boolean;
	shopDomain: string | null;
	gmailConnected: boolean;
	gmailMailbox: string | null;
};

export type ShopifyWholesaleCustomer = {
	id: string;
	email: string;
	name: string;
	company: string;
	tags: string[];
	orders: number;
	spent: number;
	city: string;
	address: string;
	taxExempt: boolean;
	companyNames: string[];
};

export type WholesaleState = {
	customers: WholesaleCustomer[];
	shipments: WholesaleShipment[];
	sites: WholesaleSite[];
	sync: WholesaleSyncState;
	me: string;
};
