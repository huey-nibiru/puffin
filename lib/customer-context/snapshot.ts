export type CustomerContextShopifySnapshot = {
	found: boolean;
	orderCount: number;
	lifetimeSpend: number;
	currencyCode: string | null;
	refundRate: number | null;
	rfmGroup: string | null;
	predictedSpend: string | null;
	subscriberStatus: string | null;
	customerSince: string | null;
};

export function readShopifySnapshot(
	value: unknown,
): CustomerContextShopifySnapshot | null {
	if (!value || typeof value !== "object") return null;
	const snapshot = value as Partial<CustomerContextShopifySnapshot>;
	if (typeof snapshot.found !== "boolean") return null;
	return {
		found: snapshot.found,
		orderCount: numberOrZero(snapshot.orderCount),
		lifetimeSpend: numberOrZero(snapshot.lifetimeSpend),
		currencyCode:
			typeof snapshot.currencyCode === "string" ? snapshot.currencyCode : null,
		refundRate:
			typeof snapshot.refundRate === "number" && Number.isFinite(snapshot.refundRate)
				? snapshot.refundRate
				: null,
		rfmGroup: typeof snapshot.rfmGroup === "string" ? snapshot.rfmGroup : null,
		predictedSpend:
			typeof snapshot.predictedSpend === "string" ? snapshot.predictedSpend : null,
		subscriberStatus:
			typeof snapshot.subscriberStatus === "string"
				? snapshot.subscriberStatus
				: null,
		customerSince:
			typeof snapshot.customerSince === "string" ? snapshot.customerSince : null,
	};
}

function numberOrZero(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
