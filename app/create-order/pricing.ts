export type OrderTotals = {
	bottleCount: number;
	pumpCount: number;
	bottlesSubtotal: number;
	discountPercent: number;
	discountAmount: number;
	pumpTotal: number;
	total: number;
};

export type PricedLine = {
	kind: "flavor" | "pump";
	price: number;
	quantity: number;
};

export function stockUpDiscountPercent(
	bottleCount: number,
	tiers: { bottles: number; percent: number }[],
): number {
	let percent = 0;
	const ordered = [...tiers].sort((a, b) => a.bottles - b.bottles);
	for (const tier of ordered) {
		if (bottleCount >= tier.bottles) percent = tier.percent;
	}
	return percent;
}

export function calculateOrderTotals(
	lines: PricedLine[],
	stockUp: boolean,
	tiers: { bottles: number; percent: number }[],
): OrderTotals {
	const flavors = lines.filter((line) => line.kind === "flavor");
	const pumps = lines.filter((line) => line.kind === "pump");
	const bottleCount = flavors.reduce((sum, line) => sum + line.quantity, 0);
	const pumpCount = pumps.reduce((sum, line) => sum + line.quantity, 0);
	const bottlesSubtotal = roundMoney(
		flavors.reduce((sum, line) => sum + line.price * line.quantity, 0),
	);
	const discountPercent = stockUp ? stockUpDiscountPercent(bottleCount, tiers) : 0;
	const discountAmount = roundMoney(bottlesSubtotal * (discountPercent / 100));
	const pumpTotal = roundMoney(
		pumps.reduce((sum, line) => sum + line.price * line.quantity, 0),
	);

	return {
		bottleCount,
		pumpCount,
		bottlesSubtotal,
		discountPercent,
		discountAmount,
		pumpTotal,
		total: roundMoney(bottlesSubtotal - discountAmount + pumpTotal),
	};
}

export function roundMoney(amount: number): number {
	return Math.round(amount * 100) / 100;
}

export function formatMoney(amount: number): string {
	return new Intl.NumberFormat("en-US", {
		style: "currency",
		currency: "USD",
		minimumFractionDigits: 2,
	}).format(amount);
}

export function sharedUnitPrice(prices: number[]): number | null {
	if (!prices.length) return null;
	const first = prices[0];
	return prices.every((price) => price === first) ? first : null;
}
