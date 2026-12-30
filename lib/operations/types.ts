export type OpsView = "inv" | "calc" | "orders" | "spend" | "map" | "setup";

export type OpsPoStatus =
	| "draft"
	| "approved"
	| "sent"
	| "confirmed"
	| "shipped"
	| "received"
	| "cancelled";

export type OpsApprover = {
	key: string;
	name: string;
	email: string;
};

export type OpsNavItem = {
	v: OpsView;
	label: string;
	on: boolean;
};

export type OpsConfig = {
	brand: string;
	accent: string;
	currency: string;
	hide: Record<string, boolean>;
	overage: number;
	packOver: number;
	bpp: number;
	toteKg: number;
	shipName: string;
	shipAddr: string;
	lat: string;
	lng: string;
	sender: string;
	approvers: OpsApprover[];
	nav: OpsNavItem[];
};

export type OpsPlan = {
	bottles: Record<string, number>;
};

export type OpsSupplier = {
	name: string;
	code: string;
	emails: string[];
	city: string;
	lat: string | number;
	lng: string | number;
};

export type OpsIngredient = {
	name: string;
	sup: string;
	unit?: string;
	price?: number;
	priceSrc?: string;
	onHand?: number;
	kind?: "pack";
	per?: number;
	ord?: number;
	po?: boolean;
	shopifyVariantId?: string;
	shopifyProductId?: string;
};

export type OpsRecipeLine = {
	ing: string;
	q: number;
};

export type OpsFlavor = {
	name: string;
	sku: string;
	order: number;
	active: boolean;
	recipe: OpsRecipeLine[];
};

export type OpsPoLine = {
	ing: string;
	lbs: number;
	unit: string;
	price: number;
	split?: string;
};

export type OpsApproval = {
	at: number;
	uid: string;
	name: string;
};

export type OpsShip = {
	shipDate?: string;
	eta?: string;
	carrier?: string;
	track?: string;
};

export type OpsLog = {
	ts: number;
	text: string;
};

export type OpsPo = {
	num: string;
	sup: string;
	supName: string;
	to: string[];
	cc: string[];
	date: string;
	created: number;
	status: OpsPoStatus;
	lines: OpsPoLine[];
	approvals: Record<string, OpsApproval>;
	plan: Array<{ flavor: string; bottles: number }>;
	ship: OpsShip;
	log: OpsLog[];
	note?: string;
	invoice?: number | "";
	draftUrl?: string;
	threadId?: string;
	threadUrl?: string;
	sentAt?: number;
	receivedAt?: string;
	replies?: number;
};

export type OpsLedgerKind = "estimate" | "planner" | "manual" | "email";

export type OpsLedger = {
	date: string;
	sup: string;
	ref: string;
	desc: string;
	amount: number;
	kind: OpsLedgerKind;
};

export type OpsCalcRow = {
	need: number;
	by: Record<string, number>;
	pack: boolean;
	unit: string;
	noPO: boolean;
	gross: number;
	onHand: number;
	ordered: number;
	net: number;
	sup: string;
	price: number;
	cost: number;
	useCost: number;
};

export type OpsPoDraftLine = {
	ing: string;
	lbs: number;
	price: number;
	unit: string;
	by: Record<string, number>;
};

export type OpsState = {
	sups: Record<string, OpsSupplier>;
	ings: Record<string, OpsIngredient>;
	flavors: Record<string, OpsFlavor>;
	cfg: OpsConfig;
	plan: OpsPlan;
	pos: Record<string, OpsPo>;
	ledger: Record<string, OpsLedger>;
	sync: {
		shopConnected: boolean;
		shopDomain: string | null;
		gmailConnected: boolean;
		gmailMailbox: string | null;
		lastImportedAt: string | null;
	};
	me: {
		id: string;
		name: string;
		email: string;
	};
};

export type ShopifyVariantImport = {
	id: string;
	productId: string;
	title: string;
	sku: string;
	inventoryQuantity: number;
	productTitle: string;
	vendor: string;
	status: string;
	unitCost: number;
};

export type SalesLine = {
	cancelledAt: string | null;
	test: boolean;
	variantId: string | null;
	quantity: number;
};

export type OutboundOrder = {
	name: string;
	createdAt: string;
	displayFulfillmentStatus: string;
};
