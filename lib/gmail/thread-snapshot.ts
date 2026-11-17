import { and, count, eq, max, or, sql } from "drizzle-orm";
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

function toIso(value: Date | string | null | undefined): string | null {
	if (!value) return null;
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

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

	const replyFilter =
		gmailThreadId && !isSyntheticGmailThreadId(gmailThreadId)
			? and(
					eq(replies.status, "sent"),
					or(
						eq(replies.ticketId, ticketId),
						eq(replies.gmailThreadId, gmailThreadId),
					),
				)
			: and(eq(replies.ticketId, ticketId), eq(replies.status, "sent"));

	const [inbound, outbound] = await Promise.all([
		db
			.select({
				messageCount: count(),
				latestAt: max(emails.receivedAt),
			})
			.from(emails)
			.where(emailFilter),
		db
			.select({
				messageCount: count(),
				latestAt: sql<Date | null>`max(coalesce(${replies.sentAt}, ${replies.createdAt}))`,
			})
			.from(replies)
			.where(replyFilter),
	]);

	const inboundCount = Number(inbound[0]?.messageCount ?? 0);
	const outboundCount = Number(outbound[0]?.messageCount ?? 0);
	const latestInboundAt = toIso(inbound[0]?.latestAt);
	const latestOutboundAt = toIso(outbound[0]?.latestAt);
	const latestAt =
		latestInboundAt && latestOutboundAt
			? latestInboundAt > latestOutboundAt
				? latestInboundAt
				: latestOutboundAt
			: (latestInboundAt ?? latestOutboundAt);
	const messageCount = inboundCount + outboundCount;

	return {
		key: `${messageCount}:${latestAt ?? ""}`,
		messageCount,
		inboundCount,
		latestAt,
		latestInboundAt,
	};
}
