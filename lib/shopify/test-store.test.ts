import { afterEach, describe, expect, it, vi } from "vitest";
import { shopifyTestStoreDomain } from "./test-store-env";

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("shopify test store", () => {
	it("reads the env store outside production", () => {
		vi.stubEnv("NODE_ENV", "development");
		vi.stubEnv("SHOPIFY_SHOP_DOMAIN", "DrinkNooly.myshopify.com");
		vi.stubEnv("SHOPIFY_CLIENT_ID", "client");
		vi.stubEnv("SHOPIFY_CLIENT_SECRET", "secret");
		expect(shopifyTestStoreDomain()).toBe("drinknooly.myshopify.com");
	});

	it("stays off in production", () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("SHOPIFY_SHOP_DOMAIN", "drinknooly.myshopify.com");
		vi.stubEnv("SHOPIFY_CLIENT_ID", "client");
		vi.stubEnv("SHOPIFY_CLIENT_SECRET", "secret");
		expect(shopifyTestStoreDomain()).toBeNull();
	});

	it("stays off without a shop domain", () => {
		vi.stubEnv("NODE_ENV", "development");
		vi.stubEnv("SHOPIFY_SHOP_DOMAIN", "");
		vi.stubEnv("SHOPIFY_CLIENT_ID", "client");
		vi.stubEnv("SHOPIFY_CLIENT_SECRET", "secret");
		expect(shopifyTestStoreDomain()).toBeNull();
	});
});

