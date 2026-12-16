import { describe, expect, it } from "vitest";
import {
	buildContextComparison,
	describeEmailHistory,
	unmatchedShopifySnapshot,
	type ShopifyContextSnapshot,
} from "./compare";

const shopper: ShopifyContextSnapshot = {
	matched: true,
	orders: 4,
	lifetimeSpend: 128,
	currencyCode: "USD",
	rfmGroup: "LOYAL",
	subscriberStatus: "active",
	recentOrders: [],
};

describe("email history phrasing", () => {
	it("says all classified as other when every email is other", () => {
		expect(describeEmailHistory({ other: 3 })).toBe("All classified as other.");
	});

	it("says all of the label when every email is one type", () => {
		expect(describeEmailHistory({ wismo: 2 })).toBe("All WISMO.");
		expect(describeEmailHistory({ damaged_item: 1 })).toBe("All damaged item.");
	});

	it("lists mixed types with counts", () => {
		expect(describeEmailHistory({ wismo: 2, refund_request: 1 })).toBe(
			"3 emails: 2 WISMO, 1 refund request.",
		);
	});
});

describe("Shopify comparison", () => {
	it("sets buying habits next to a single email type", () => {
		expect(buildContextComparison({ wismo: 2 }, shopper)).toBe(
			"All WISMO. Shopify shows 4 orders, $128.00 lifetime spend, RFM group Loyal customer, and an active subscriber.",
		);
	});

	it("says there is no purchase history when Shopify has no customer", () => {
		expect(buildContextComparison({ other: 3 }, unmatchedShopifySnapshot())).toBe(
			"All classified as other. There is no purchase history.",
		);
	});

	it("does not invent orders when the snapshot is missing", () => {
		expect(buildContextComparison({ refund_request: 2, wismo: 1 }, null)).toBe(
			"3 emails: 2 refund request, 1 WISMO.",
		);
	});
});
