import { describe, it, expect, beforeEach, vi } from "vitest";
import { db } from "@/db";
import { messages, tickets, workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ingestChannelMessage } from "../ingest-message";
import type { ChannelMessage } from "../types";

// Mock the triage function
vi.mock("@/lib/triage/classify-message", () => ({
	classifyAndPromoteMessage: vi.fn(),
}));

describe("ingestChannelMessage", () => {
	let workspaceId: string;

	beforeEach(async () => {
		// Create test workspace
		const [workspace] = await db
			.insert(workspaces)
			.values({
				slug: `test-${Date.now()}`,
				name: "Test Workspace",
				supportFromName: "Test Support",
				supportFromEmail: "support@test.com",
				ticketPrefix: "TEST",
				signature: "Best,\nTest Team",
			})
			.returning({ id: workspaces.id });

		workspaceId = workspace.id;
	});

	it("should ingest a new WhatsApp message and create ticket", async () => {
		const message: ChannelMessage = {
			externalId: "whatsapp-msg-1",
			externalThreadId: "whatsapp-thread-1",
			fromIdentifier: "+1234567890",
			fromName: "John Doe",
			bodyText: "I need help with my order",
			receivedAt: new Date(),
		};

		const result = await ingestChannelMessage(workspaceId, "whatsapp", message);

		expect(result.isNewTicket).toBe(true);
		expect(result.ticketId).toBeDefined();
		expect(result.messageId).toBeDefined();

		// Verify ticket was created
		const [ticket] = await db
			.select()
			.from(tickets)
			.where(eq(tickets.id, result.ticketId!))
			.limit(1);

		expect(ticket).toBeDefined();
		expect(ticket.channel).toBe("whatsapp");
		expect(ticket.externalThreadId).toBe("whatsapp-thread-1");
		expect(ticket.customerName).toBe("John Doe");
		expect(ticket.status).toBe("open");

		// Verify message was created
		const [msg] = await db
			.select()
			.from(messages)
			.where(eq(messages.id, result.messageId))
			.limit(1);

		expect(msg).toBeDefined();
		expect(msg.channel).toBe("whatsapp");
		expect(msg.externalId).toBe("whatsapp-msg-1");
		expect(msg.bodyText).toBe("I need help with my order");
		expect(msg.ticketId).toBe(result.ticketId);
	});

	it("should not create duplicate messages", async () => {
		const message: ChannelMessage = {
			externalId: "instagram-msg-1",
			externalThreadId: "instagram-thread-1",
			fromIdentifier: "instagram-user-123",
			bodyText: "Hello",
			receivedAt: new Date(),
		};

		const result1 = await ingestChannelMessage(workspaceId, "instagram", message);
		const result2 = await ingestChannelMessage(workspaceId, "instagram", message);

		expect(result1.messageId).toBe(result2.messageId);
		expect(result1.isNewTicket).toBe(true);
		expect(result2.isNewTicket).toBe(false);
	});

	it("should add messages to existing ticket thread", async () => {
		const threadId = "facebook-thread-1";

		const message1: ChannelMessage = {
			externalId: "facebook-msg-1",
			externalThreadId: threadId,
			fromIdentifier: "facebook-user-123",
			bodyText: "First message",
			receivedAt: new Date(),
		};

		const message2: ChannelMessage = {
			externalId: "facebook-msg-2",
			externalThreadId: threadId,
			fromIdentifier: "facebook-user-123",
			bodyText: "Second message",
			receivedAt: new Date(),
		};

		const result1 = await ingestChannelMessage(workspaceId, "facebook", message1);
		const result2 = await ingestChannelMessage(workspaceId, "facebook", message2);

		expect(result1.isNewTicket).toBe(true);
		expect(result2.isNewTicket).toBe(false);
		expect(result1.ticketId).toBe(result2.ticketId);
		expect(result1.messageId).not.toBe(result2.messageId);
	});

	it("should extract email from identifier", async () => {
		const message: ChannelMessage = {
			externalId: "livechat-msg-1",
			externalThreadId: "livechat-session-1",
			fromIdentifier: "customer@example.com",
			bodyText: "Live chat message",
			receivedAt: new Date(),
		};

		const result = await ingestChannelMessage(workspaceId, "livechat", message);

		const [ticket] = await db
			.select()
			.from(tickets)
			.where(eq(tickets.id, result.ticketId!))
			.limit(1);

		expect(ticket.customerEmail).toBe("customer@example.com");
	});

	it("should generate synthetic email for phone numbers", async () => {
		const message: ChannelMessage = {
			externalId: "whatsapp-msg-2",
			externalThreadId: "whatsapp-thread-2",
			fromIdentifier: "whatsapp:+1234567890",
			bodyText: "Phone message",
			receivedAt: new Date(),
		};

		const result = await ingestChannelMessage(workspaceId, "whatsapp", message);

		const [ticket] = await db
			.select()
			.from(tickets)
			.where(eq(tickets.id, result.ticketId!))
			.limit(1);

		expect(ticket.customerEmail).toBe("1234567890@external.message");
	});
});
