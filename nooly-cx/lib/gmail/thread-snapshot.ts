import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { emails, replies } from "@/db/schema";
import { isSyntheticGmailThreadId } from "./send-reply";

export type TicketThreadSnapshot = {
	key: string;
	messageCount: number;
	inboundCount: number;
	latestAt: string | null;
	latestInboundAt: string | null;
};

export async function getTicketThreadSnapshot(
	ticketId: string,
	gmailThreadId: string,
): Promise<TicketThreadSnapshot> {
	const emailFilter =
		gmailThreadId && !isSyntheticGmailThreadId(gmailThreadId)
			? or(
					eq(emails.ticketId, ticketId),
					eq(emails.gmailThreadId, gmailThreadId),
				)
			: eq(emails.ticketId, ticketId);

	const [inbound, outbound] = await Promise.all([
		db
			.select({
				id: emails.id,
				receivedAt: emails.receivedAt,
			})
			.from(emails)
			.where(emailFilter),
		db
			.select({
				id: replies.id,
				sentAt: replies.sentAt,
				createdAt: replies.createdAt,
			})
			.from(replies)
			.where(and(eq(replies.ticketId, ticketId), eq(replies.status, "sent"))),
	]);

	const inboundTimes = inbound.map((row) => row.receivedAt.getTime());
	const times = [
		...inboundTimes,
		...outbound.map((row) => (row.sentAt ?? row.createdAt).getTime()),
	];
	const latestAt =
		times.length > 0 ? new Date(Math.max(...times)).toISOString() : null;
	const latestInboundAt =
		inboundTimes.length > 0
			? new Date(Math.max(...inboundTimes)).toISOString()
			: null;
	const messageCount = inbound.length + outbound.length;

	return {
		key: `${messageCount}:${latestAt ?? ""}`,
		messageCount,
		inboundCount: inbound.length,
		latestAt,
		latestInboundAt,
	};
}
