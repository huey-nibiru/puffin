import { NextResponse, type NextRequest } from "next/server";
import { getChannelProvider } from "@/lib/channels/registry";
import { ingestChannelMessage } from "@/lib/channels/ingest-message";

/**
 * WhatsApp webhook handler.
 * Receives messages from Twilio or WhatsApp Cloud API.
 */
export async function POST(request: NextRequest) {
	try {
		const workspaceId = request.headers.get("x-workspace-id");
		if (!workspaceId) {
			return NextResponse.json({ error: "Missing workspace ID" }, { status: 400 });
		}

		const signature = request.headers.get("x-twilio-signature") || 
			request.headers.get("x-hub-signature-256") || "";
		
		const payload = await request.json();

		const provider = await getChannelProvider(workspaceId, "whatsapp");

		// Verify webhook signature
		if (!provider.verifyWebhook(payload, signature)) {
			return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
		}

		// Parse the message
		const message = provider.parseInboundMessage(payload);
		if (!message) {
			return NextResponse.json({ error: "Invalid message format" }, { status: 400 });
		}

		// Ingest into database and create/update ticket
		const result = await ingestChannelMessage(workspaceId, "whatsapp", message);

		return NextResponse.json({
			success: true,
			messageId: result.messageId,
			ticketId: result.ticketId,
			isNewTicket: result.isNewTicket,
		});
	} catch (error) {
		console.error("WhatsApp webhook error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/**
 * Webhook verification for WhatsApp Cloud API
 */
export async function GET(request: NextRequest) {
	const params = request.nextUrl.searchParams;
	const mode = params.get("hub.mode");
	const token = params.get("hub.verify_token");
	const challenge = params.get("hub.challenge");

	const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN || "fake-verify-token";

	if (mode === "subscribe" && token === verifyToken) {
		return new NextResponse(challenge, { status: 200 });
	}

	return NextResponse.json({ error: "Invalid verification" }, { status: 403 });
}
