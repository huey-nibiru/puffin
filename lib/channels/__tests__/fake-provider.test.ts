import { describe, it, expect } from "vitest";
import { FakeChannelProvider, createFakeInboundMessage } from "../fake-provider";

describe("FakeChannelProvider", () => {
	it("should verify fake signatures", () => {
		const provider = new FakeChannelProvider("whatsapp");
		expect(provider.verifyWebhook({}, "fake-signature")).toBe(true);
		expect(provider.verifyWebhook({}, "fake-test-123")).toBe(true);
		expect(provider.verifyWebhook({}, "invalid")).toBe(false);
	});

	it("should parse inbound messages", () => {
		const provider = new FakeChannelProvider("whatsapp");
		const { payload } = createFakeInboundMessage({
			channel: "whatsapp",
			from: "+1234567890",
			fromName: "Test User",
			text: "Hello support",
		});

		const message = provider.parseInboundMessage(payload);
		expect(message).toBeDefined();
		expect(message?.fromIdentifier).toBe("+1234567890");
		expect(message?.fromName).toBe("Test User");
		expect(message?.bodyText).toBe("Hello support");
		expect(message?.metadata?.fake).toBe(true);
	});

	it("should send messages", async () => {
		const provider = new FakeChannelProvider("whatsapp");
		const result = await provider.sendMessage({
			threadId: "thread-123",
			toIdentifier: "+1234567890",
			bodyText: "Thanks for contacting us",
		});

		expect(result.externalMessageId).toMatch(/^fake-msg-/);
		expect(result.externalThreadId).toBe("thread-123");
	});

	it("should return config schema", () => {
		const provider = new FakeChannelProvider("livechat");
		const schema = provider.getConfigSchema();
		expect(schema.enabled).toBeDefined();
		expect(schema.enabled.type).toBe("boolean");
	});
});

describe("createFakeInboundMessage", () => {
	it("should create valid message payload", () => {
		const { payload, signature } = createFakeInboundMessage({
			channel: "instagram",
			from: "instagram-user-123",
			text: "Need help with order",
		});

		expect(signature).toBe("fake-signature");
		expect(payload).toHaveProperty("externalId");
		expect(payload).toHaveProperty("externalThreadId");
		expect(payload).toHaveProperty("from", "instagram-user-123");
		expect(payload).toHaveProperty("text", "Need help with order");
	});

	it("should use provided thread ID", () => {
		const { payload } = createFakeInboundMessage({
			channel: "whatsapp",
			from: "+1234567890",
			text: "Test",
			threadId: "my-thread-id",
		});

		expect((payload as { externalThreadId: string }).externalThreadId).toBe("my-thread-id");
	});
});
