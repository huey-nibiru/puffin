import { FLAVOR_PRICE, PUMP_PRICE, STOCK_UP_TIERS } from "./catalog";

export type OrderTotals = {
	bottleCount: number;
	pumpCount: number;
	bottlesSubtotal: number;
	discountPercent: number;
	discountAmount: number;
	pumpTotal: number;
	total: number;
};

export function stockUpDiscountPercent(bottleCount: number): number {
	let percent = 0;
	for (const tier of STOCK_UP_TIERS) {
		if (bottleCount >= tier.bottles) percent = tier.percent;
	}
	return percent;
}

export function calculateOrderTotals(
	bottleCount: number,
	pumpCount: number,
	stockUp: boolean,
): OrderTotals {
	const bottlesSubtotal = roundMoney(bottleCount * FLAVOR_PRICE);
	const discountPercent = stockUp ? stockUpDiscountPercent(bottleCount) : 0;
	const discountAmount = roundMoney(bottlesSubtotal * (discountPercent / 100));
	const pumpTotal = roundMoney(pumpCount * PUMP_PRICE);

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
