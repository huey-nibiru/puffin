import { NextResponse, type NextRequest } from "next/server";
import { getChannelProvider } from "@/lib/channels/registry";
import { ingestChannelMessage } from "@/lib/channels/ingest-message";

/**
 * Live chat webhook/API handler.
 * Receives messages from embedded chat widget.
 */
export async function POST(request: NextRequest) {
	try {
		const workspaceId = request.headers.get("x-workspace-id");
		if (!workspaceId) {
			return NextResponse.json({ error: "Missing workspace ID" }, { status: 400 });
		}

		const payload = await request.json();
		const widgetToken = request.headers.get("x-widget-token") || payload.widgetToken || "";

		const provider = await getChannelProvider(workspaceId, "livechat");

		// Verify widget token
		if (!provider.verifyWebhook(payload, widgetToken)) {
			return NextResponse.json({ error: "Invalid widget token" }, { status: 401 });
		}

		// Parse the message
		const message = provider.parseInboundMessage(payload);
		if (!message) {
			return NextResponse.json({ error: "Invalid message format" }, { status: 400 });
		}

		// Ingest into database and create/update ticket
		const result = await ingestChannelMessage(workspaceId, "livechat", message);

		return NextResponse.json({
			success: true,
			messageId: result.messageId,
			ticketId: result.ticketId,
			isNewTicket: result.isNewTicket,
		});
	} catch (error) {
		console.error("Live chat webhook error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/**
 * Poll for new messages in a live chat session.
 * Used by widget for real-time updates.
 */
export async function GET(request: NextRequest) {
	try {
		const params = request.nextUrl.searchParams;
		const sessionId = params.get("sessionId");
		const since = params.get("since");
		const workspaceId = request.headers.get("x-workspace-id");

		if (!workspaceId || !sessionId) {
			return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
		}

		const { db } = await import("@/db");
		const { messages, replies } = await import("@/db/schema");
		const { eq, and, gt } = await import("drizzle-orm");

		const sinceDate = since ? new Date(Number(since)) : new Date(0);

		// Get inbound messages
		const inboundMessages = await db
			.select({
				id: messages.id,
				text: messages.bodyText,
				from: messages.fromIdentifier,
				timestamp: messages.receivedAt,
				type: messages.channel,
			})
			.from(messages)
			.where(
				and(
					eq(messages.workspaceId, workspaceId),
					eq(messages.externalThreadId, sessionId),
					gt(messages.receivedAt, sinceDate),
				),
			)
			.orderBy(messages.receivedAt);

		// Get outbound replies
		const outboundReplies = await db
			.select({
				id: replies.id,
				text: replies.bodyText,
				from: replies.fromEmail,
				timestamp: replies.sentAt,
				type: replies.channel,
			})
			.from(replies)
			.where(
				and(
					eq(replies.workspaceId, workspaceId),
					eq(replies.externalThreadId, sessionId),
					eq(replies.status, "sent"),
					gt(replies.sentAt, sinceDate),
				),
			)
			.orderBy(replies.sentAt);

		return NextResponse.json({
			messages: [...inboundMessages, ...outboundReplies].sort(
				(a, b) => (a.timestamp?.getTime() ?? 0) - (b.timestamp?.getTime() ?? 0),
			),
		});
	} catch (error) {
		console.error("Live chat poll error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
