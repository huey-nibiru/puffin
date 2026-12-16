import { formatCurrency } from "@/app/ticket-queue/_shared/format";

/** Ignore reasons and ticket categories stored on the context ledger. */
export const CONTEXT_EMAIL_TYPES = [
	"order_confirmation",
	"marketing",
	"spam",
	"vendor",
	"out_of_office",
	"duplicate",
	"other",
	"damaged_item",
	"refund_request",
	"wismo",
	"missing_item",
	"general_inquiry",
] as const;

export type ContextEmailType = (typeof CONTEXT_EMAIL_TYPES)[number];

const TYPE_LABELS: Record<string, string> = {
	order_confirmation: "order confirmation",
	marketing: "marketing",
	spam: "spam",
	vendor: "vendor",
	out_of_office: "out of office",
	duplicate: "duplicate",
	other: "other",
	damaged_item: "damaged item",
	refund_request: "refund request",
	wismo: "WISMO",
	missing_item: "missing item",
	general_inquiry: "general inquiry",
};

const RFM_LABELS: Record<string, string> = {
	CHAMPIONS: "Champions",
	LOYAL: "Loyal customer",
	ACTIVE: "Active customer",
	AT_RISK: "At risk",
	ALMOST_LOST: "Almost lost",
	PREVIOUSLY_LOYAL: "Previously loyal",
	DORMANT: "Dormant",
	NEW: "New customer",
	PROMISING: "Promising",
	PROSPECTS: "Prospect",
	NEEDS_ATTENTION: "Needs attention",
};

export type ShopifyContextSnapshot = {
	matched: boolean;
	orders: number | null;
	lifetimeSpend: number | null;
	currencyCode: string | null;
	rfmGroup: string | null;
	subscriberStatus: string | null;
	recentOrders: { name: string; createdAt: string }[];
};

export type ShopifyFactLabels = {
	orders: string;
	lifetimeSpend: string;
	rfmGroup: string;
	subscriber: string;
};

const CONTEXT_TYPE_SET = new Set<string>(CONTEXT_EMAIL_TYPES);

export function normalizeContextEmailType(
	value: string | null | undefined,
): ContextEmailType {
	const type = value?.trim() ?? "";
	return CONTEXT_TYPE_SET.has(type) ? (type as ContextEmailType) : "other";
}

export function normalizeCounts(value: unknown): Record<string, number> {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {};
	const counts: Record<string, number> = {};
	for (const [key, count] of Object.entries(value as Record<string, unknown>)) {
		const parsed = typeof count === "number" ? count : Number(count);
		if (!Number.isFinite(parsed) || parsed <= 0) continue;
		counts[key] = parsed;
	}
	return counts;
}

export function asShopifySnapshot(value: unknown): ShopifyContextSnapshot | null {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const row = value as Partial<ShopifyContextSnapshot>;
	if (typeof row.matched !== "boolean") return null;
	const recentOrders = Array.isArray(row.recentOrders)
		? row.recentOrders.flatMap((order) => {
				if (!order || typeof order !== "object") return [];
				const name = "name" in order ? order.name : null;
				const createdAt = "createdAt" in order ? order.createdAt : null;
				if (typeof name !== "string" || typeof createdAt !== "string") return [];
				return [{ name, createdAt }];
			})
		: [];
	return {
		matched: row.matched,
		orders: typeof row.orders === "number" ? row.orders : null,
		lifetimeSpend: typeof row.lifetimeSpend === "number" ? row.lifetimeSpend : null,
		currencyCode: typeof row.currencyCode === "string" ? row.currencyCode : null,
		rfmGroup: typeof row.rfmGroup === "string" ? row.rfmGroup : null,
		subscriberStatus:
			typeof row.subscriberStatus === "string" ? row.subscriberStatus : null,
		recentOrders,
	};
}

export function unmatchedShopifySnapshot(): ShopifyContextSnapshot {
	return {
		matched: false,
		orders: null,
		lifetimeSpend: null,
		currencyCode: null,
		rfmGroup: null,
		subscriberStatus: null,
		recentOrders: [],
	};
}

/** Words used when every email is one type: "all {label}". */
export function sentenceLabel(type: string): string {
	return TYPE_LABELS[type] ?? type.replaceAll("_", " ");
}

export function breakdownLabel(type: string): string {
	if (type === "wismo") return "WISMO";
	if (type === "other") return "Other";
	const phrase = sentenceLabel(type);
	return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

export function countEntries(
	counts: Record<string, number>,
): { type: string; label: string; count: number }[] {
	return Object.entries(counts)
		.filter(([, count]) => count > 0)
		.sort(
			(a, b) => b[1] - a[1] || sentenceLabel(a[0]).localeCompare(sentenceLabel(b[0])),
		)
		.map(([type, count]) => ({
			type,
			label: breakdownLabel(type),
			count,
		}));
}

/**
 * Email-history half of the summary. A single type is "all …", never
 * "3 emails: 3 other".
 */
export function describeEmailHistory(counts: Record<string, number>): string {
	const entries = Object.entries(normalizeCounts(counts));
	const total = entries.reduce((sum, [, count]) => sum + count, 0);
	if (total === 0 || entries.length === 0) return "No customer emails recorded yet.";
	if (entries.length === 1) {
		const [type] = entries[0];
		if (type === "other") return "All classified as other.";
		return `All ${sentenceLabel(type)}.`;
	}
	const parts = entries
		.sort(
			(a, b) => b[1] - a[1] || sentenceLabel(a[0]).localeCompare(sentenceLabel(b[0])),
		)
		.map(([type, count]) => `${count} ${sentenceLabel(type)}`);
	const noun = total === 1 ? "email" : "emails";
	return `${total} ${noun}: ${parts.join(", ")}.`;
}

export function followUpLine(count: number): string {
	if (count === 1) return "1 follow-up";
	return `${count} follow-ups`;
}

export function rfmLabel(group: string | null | undefined): string | null {
	if (!group?.trim()) return null;
	const known = RFM_LABELS[group] ?? RFM_LABELS[group.toUpperCase()];
	if (known) return known;
	return group.replaceAll("_", " ").toLowerCase();
}

export function subscriberLabel(status: string | null | undefined): string | null {
	if (!status?.trim()) return null;
	const value = status.trim().toLowerCase();
	if (value === "active") return "Active";
	if (value === "paused") return "Paused";
	if (value === "never_subscribed") return "Never subscribed";
	if (value === "cancelled" || value === "canceled") return "Cancelled";
	const phrase = value.replaceAll("_", " ");
	return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

export function shopifyFactLabels(
	snapshot: ShopifyContextSnapshot,
): ShopifyFactLabels {
	return {
		orders: snapshot.orders == null ? "—" : String(snapshot.orders),
		lifetimeSpend:
			snapshot.lifetimeSpend == null
				? "—"
				: money(snapshot.lifetimeSpend, snapshot.currencyCode),
		rfmGroup: rfmLabel(snapshot.rfmGroup) ?? "—",
		subscriber: subscriberLabel(snapshot.subscriberStatus) ?? "—",
	};
}

/**
 * One sentence to one short paragraph setting Shopify buying habits next to
 * email history. A missing snapshot (lookup failed or not done) does not
 * invent orders. No matching customer says there is no purchase history.
 */
export function buildContextComparison(
	counts: Record<string, number>,
	snapshot: ShopifyContextSnapshot | null,
): string {
	const history = describeEmailHistory(counts);
	const shopify = describeShopify(snapshot);
	if (!shopify) return history;
	return `${history} ${shopify}`;
}

function describeShopify(snapshot: ShopifyContextSnapshot | null): string | null {
	if (!snapshot) return null;
	if (!snapshot.matched) return "There is no purchase history.";

	const parts: string[] = [];
	if (snapshot.orders != null) {
		parts.push(snapshot.orders === 1 ? "1 order" : `${snapshot.orders} orders`);
	}
	if (snapshot.lifetimeSpend != null) {
		parts.push(`${money(snapshot.lifetimeSpend, snapshot.currencyCode)} lifetime spend`);
	}
	const rfm = rfmLabel(snapshot.rfmGroup);
	if (rfm) parts.push(`RFM group ${rfm}`);
	const subscriber = subscriberPhrase(snapshot.subscriberStatus);
	if (subscriber) parts.push(subscriber);
	if (parts.length === 0) return "There is no purchase history.";
	return `Shopify shows ${joinClauses(parts)}.`;
}

function subscriberPhrase(status: string | null | undefined): string | null {
	if (!status?.trim()) return null;
	const value = status.trim().toLowerCase();
	if (value === "active") return "an active subscriber";
	if (value === "paused") return "a paused subscriber";
	if (value === "never_subscribed") return "not a subscriber";
	if (value === "cancelled" || value === "canceled") return "a cancelled subscriber";
	return `a ${value.replaceAll("_", " ")} subscriber`;
}

function joinClauses(parts: string[]): string {
	if (parts.length === 1) return parts[0];
	if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
	return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

function money(amount: number, currency: string | null): string {
	try {
		return formatCurrency(amount, currency || "USD");
	} catch {
		return formatCurrency(amount);
	}
}
