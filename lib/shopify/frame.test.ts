import { describe, expect, it } from "vitest";
import { isShopDomain } from "./frame";

describe("shop domain", () => {
	it("accepts a shop domain", () => {
		expect(isShopDomain("Ada-Store.myshopify.com")).toBe(true);
		expect(isShopDomain("not-a-shop.example")).toBe(false);
	});
});
