import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { emails, replies } from "@/db/schema";
import { isSyntheticGmailThreadId } from "./send-reply";

export type TicketThreadSnapshot = {
	key: string;
	messageCount: number;
	latestAt: string | null;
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

	const times = [
		...inbound.map((row) => row.receivedAt.getTime()),
		...outbound.map((row) => (row.sentAt ?? row.createdAt).getTime()),
	];
	const latestAt =
		times.length > 0 ? new Date(Math.max(...times)).toISOString() : null;
	const messageCount = inbound.length + outbound.length;

	return {
		key: `${messageCount}:${latestAt ?? ""}`,
		messageCount,
		latestAt,
	};
}
