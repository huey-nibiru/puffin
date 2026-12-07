import { describe, it, expect, beforeEach, vi } from "vitest";
import type { ResolutionOrder, ResolutionShippingAddress } from "../resolutions";

// Mock shopifyGraphQL
vi.mock("../client", () => ({
	shopifyGraphQL: vi.fn(),
	getShopifyShopDomain: vi.fn(async () => "test-shop.myshopify.com"),
}));

vi.mock("../orders", () => ({
	toOrderGid: vi.fn((id: string) => `gid://shopify/Order/${id}`),
	getOrderById: vi.fn(),
	invalidateCachedOrder: vi.fn(),
}));

describe("extended-actions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	const mockOrder: ResolutionOrder = {
		gid: "gid://shopify/Order/123",
		name: "#1001",
		email: "customer@example.com",
		cancelledAt: null,
		currencyCode: "USD",
		customerId: "gid://shopify/Customer/456",
		shippingAddress: {
			firstName: "John",
			lastName: "Doe",
			address1: "123 Main St",
			address2: null,
			city: "Seattle",
			provinceCode: "WA",
			zip: "98101",
			countryCode: "US",
			phone: "555-1234",
			company: null,
		},
		shippingAmount: 10,
		shippingMethod: {
			title: "Standard Shipping",
			code: "STANDARD",
			source: null,
		},
		lineItems: [
			{
				id: "gid://shopify/LineItem/1",
				title: "Test Product",
				name: "Test Product",
				sku: "TEST-001",
				quantity: 2,
				refundableQuantity: 2,
				variantId: "gid://shopify/ProductVariant/789",
				price: "25.00",
				discountedTotal: "50.00",
				currencyCode: "USD",
			},
		],
	};

	describe("refundToStoreCredit", () => {
		it("creates a gift card for store credit", async () => {
			const { shopifyGraphQL } = await import("../client");
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				giftCardCreate: {
					giftCard: {
						id: "gid://shopify/GiftCard/999",
						code: "ABCD-EFGH-IJKL",
						balance: { amount: "50.00", currencyCode: "USD" },
					},
					userErrors: [],
				},
			});

			const { refundToStoreCredit } = await import("../extended-actions");
			const result = await refundToStoreCredit({
				order: mockOrder,
				amount: 50,
				note: "Store credit for order #1001",
			});

			expect(result).toEqual({
				giftCardId: "gid://shopify/GiftCard/999",
				code: "ABCD-EFGH-IJKL",
				amount: "50.00",
				currencyCode: "USD",
			});
		});

		it("throws error for invalid amount", async () => {
			const { refundToStoreCredit } = await import("../extended-actions");
			
			await expect(
				refundToStoreCredit({
					order: mockOrder,
					amount: 0,
					note: "Test",
				})
			).rejects.toThrow("Store credit amount must be greater than $0.00");
		});

		it("throws error when Shopify returns errors", async () => {
			const { shopifyGraphQL } = await import("../client");
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				giftCardCreate: {
					giftCard: null,
					userErrors: [{ message: "Customer not found" }],
				},
			});

			const { refundToStoreCredit } = await import("../extended-actions");
			
			await expect(
				refundToStoreCredit({
					order: mockOrder,
					amount: 50,
					note: "Test",
				})
			).rejects.toThrow("Customer not found");
		});
	});

	describe("changeShippingAddress", () => {
		it("updates shipping address", async () => {
			const { shopifyGraphQL } = await import("../client");
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				orderUpdate: {
					order: {
						id: "gid://shopify/Order/123",
						name: "#1001",
					},
					userErrors: [],
				},
			});

			const { changeShippingAddress } = await import("../extended-actions");
			const newAddress: ResolutionShippingAddress = {
				firstName: "Jane",
				lastName: "Smith",
				address1: "456 Oak Ave",
				address2: "Apt 2",
				city: "Portland",
				provinceCode: "OR",
				zip: "97201",
				countryCode: "US",
				phone: "555-5678",
				company: null,
			};

			const result = await changeShippingAddress({
				orderId: "123",
				newAddress,
			});

			expect(result).toEqual({
				orderId: "gid://shopify/Order/123",
				orderName: "#1001",
			});
		});

		it("throws error for invalid address", async () => {
			const { changeShippingAddress } = await import("../extended-actions");
			const invalidAddress = {
				...mockOrder.shippingAddress!,
				address1: null,
			} as any;

			await expect(
				changeShippingAddress({
					orderId: "123",
					newAddress: invalidAddress,
				})
			).rejects.toThrow("Invalid shipping address");
		});
	});

	describe("holdFulfillment", () => {
		it("holds fulfillment on pending order", async () => {
			const { shopifyGraphQL } = await import("../client");
			
			// Mock order fulfillments query
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				order: {
					fulfillments: [
						{ id: "gid://shopify/Fulfillment/111", status: "PENDING" },
					],
				},
			});

			// Mock hold mutation
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				fulfillmentHold: {
					fulfillment: {
						id: "gid://shopify/Fulfillment/111",
						status: "ON_HOLD",
					},
					userErrors: [],
				},
			});

			const { holdFulfillment } = await import("../extended-actions");
			const result = await holdFulfillment({
				orderId: "123",
				reason: "Customer requested hold",
			});

			expect(result).toEqual({
				fulfillmentId: "gid://shopify/Fulfillment/111",
				status: "ON_HOLD",
			});
		});

		it("throws error when no pending fulfillments found", async () => {
			const { shopifyGraphQL } = await import("../client");
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				order: {
					fulfillments: [
						{ id: "gid://shopify/Fulfillment/111", status: "FULFILLED" },
					],
				},
			});

			const { holdFulfillment } = await import("../extended-actions");
			
			await expect(
				holdFulfillment({
					orderId: "123",
					reason: "Test",
				})
			).rejects.toThrow("No pending fulfillments found");
		});
	});

	describe("releaseFulfillmentHold", () => {
		it("releases held fulfillment", async () => {
			const { shopifyGraphQL } = await import("../client");
			
			// Mock order fulfillments query
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				order: {
					fulfillments: [
						{ id: "gid://shopify/Fulfillment/111", status: "ON_HOLD" },
					],
				},
			});

			// Mock release mutation
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				fulfillmentReleaseHold: {
					fulfillment: {
						id: "gid://shopify/Fulfillment/111",
						status: "PENDING",
					},
					userErrors: [],
				},
			});

			const { releaseFulfillmentHold } = await import("../extended-actions");
			const result = await releaseFulfillmentHold({
				orderId: "123",
			});

			expect(result).toEqual({
				fulfillmentId: "gid://shopify/Fulfillment/111",
				status: "PENDING",
			});
		});
	});

	describe("createDraftOrderWithPayment", () => {
		it("creates draft order with invoice URL", async () => {
			const { shopifyGraphQL } = await import("../client");
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				draftOrderCreate: {
					draftOrder: {
						id: "gid://shopify/DraftOrder/222",
						name: "#D1001",
						invoiceUrl: "https://example.com/invoice/123",
					},
					userErrors: [],
				},
			});

			const { createDraftOrderWithPayment } = await import("../extended-actions");
			const result = await createDraftOrderWithPayment({
				customerId: "gid://shopify/Customer/456",
				lineItems: [
					{ variantId: "gid://shopify/ProductVariant/789", quantity: 1, price: 25 },
				],
				note: "Draft order for customer",
				email: "customer@example.com",
			});

			expect(result).toEqual({
				draftOrderId: "gid://shopify/DraftOrder/222",
				draftOrderName: "#D1001",
				invoiceUrl: "https://example.com/invoice/123",
			});
		});
	});

	describe("tagOrder", () => {
		it("adds tags to order", async () => {
			const { shopifyGraphQL } = await import("../client");
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				tagsAdd: {
					node: {
						id: "gid://shopify/Order/123",
					},
					userErrors: [],
				},
			});

			const { tagOrder } = await import("../extended-actions");
			const result = await tagOrder({
				orderId: "123",
				tags: ["urgent", "vip"],
			});

			expect(result).toEqual({
				orderId: "gid://shopify/Order/123",
				tags: ["urgent", "vip"],
			});
		});

		it("throws error when no tags provided", async () => {
			const { tagOrder } = await import("../extended-actions");
			
			await expect(
				tagOrder({
					orderId: "123",
					tags: [],
				})
			).rejects.toThrow("At least one tag is required");
		});
	});

	describe("modifyOrderItems", () => {
		it("modifies order items via edit API", async () => {
			const { shopifyGraphQL } = await import("../client");
			
			// Mock begin
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				orderEditBegin: {
					calculatedOrder: { id: "gid://shopify/CalculatedOrder/999" },
					userErrors: [],
				},
			});

			// Mock the modification call
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				calculatedOrder: { id: "gid://shopify/CalculatedOrder/999" },
				userErrors: [],
			});

			// Mock commit
			vi.mocked(shopifyGraphQL).mockResolvedValueOnce({
				orderEditCommit: {
					order: {
						id: "gid://shopify/Order/123",
						name: "#1001",
					},
					userErrors: [],
				},
			});

			const { modifyOrderItems } = await import("../extended-actions");
			const result = await modifyOrderItems({
				orderId: "123",
				modifications: [
					{
						type: "change_quantity",
						lineItemId: "gid://shopify/LineItem/1",
						quantity: 3,
					},
				],
				note: "Modified quantities",
			});

			expect(result).toEqual({
				orderId: "gid://shopify/Order/123",
				orderName: "#1001",
			});
		});
	});
});
