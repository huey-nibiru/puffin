import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { actions, emails, replies, tickets } from "@/db/schema";
import { isActionType } from "@/app/ticket-queue/_shared/action-types";
import {
	actionAcceptsBriefingDraft,
	lineItemLabels,
	matchBriefingItems,
} from "@/lib/briefing/match";
import { getLatestBriefing } from "@/lib/briefing/store";
import { getOrderById, type ShopifyOrder } from "@/lib/shopify/orders";
import { draftReplyFromBriefing } from "./draft-from-briefing";
import { emailBodyForTriage } from "./email-body";

import { supportFromAddress } from "@/lib/gmail/send-reply";

/**
 * Rewrites an unedited system draft when a newer briefing applies, and
 * writes a fresh draft when the customer replies after the last send.
 * Agent edits and template replies are left alone.
 */
export async function refreshBriefingDraftForTicket(
	ticketId: string,
): Promise<void> {
	try {
		await refresh(ticketId);
	} catch (err) {
		console.error("[briefing] draft refresh failed:", err);
	}
}

async function refresh(ticketId: string): Promise<void> {
	const briefing = await getLatestBriefing();
	if (!briefing) return;

	const [ticket] = await db
		.select({
			id: tickets.id,
			category: tickets.category,
			orderId: tickets.orderId,
			customerName: tickets.customerName,
			customerEmail: tickets.customerEmail,
			gmailThreadId: tickets.gmailThreadId,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	if (!ticket) return;

	const [draft] = await db
		.select({
			id: replies.id,
			bodyText: replies.bodyText,
			originalBodyText: replies.originalBodyText,
			draftedBy: replies.draftedBy,
			briefingId: replies.briefingId,
			actionId: replies.actionId,
		})
		.from(replies)
		.where(and(eq(replies.ticketId, ticketId), eq(replies.status, "draft")))
		.orderBy(desc(replies.updatedAt))
		.limit(1);

	const [pending] = await db
		.select({ id: actions.id, type: actions.type })
		.from(actions)
		.where(
			and(
				eq(actions.ticketId, ticketId),
				eq(actions.status, "pending_approval"),
			),
		)
		.orderBy(desc(actions.createdAt))
		.limit(1);
	const actionType = isActionType(pending?.type) ? pending.type : null;
	if (!actionAcceptsBriefingDraft(actionType)) return;

	if (draft?.draftedBy === "user") return;
	if (draft?.briefingId && draft.bodyText !== draft.originalBodyText) return;
	if (draft && !draft.briefingId && draft.originalBodyText != null) return;
	if (draft?.briefingId === briefing.id) return;

	const order = ticket.orderId ? await loadOrder(ticket.orderId) : null;
	const facts = matchBriefingItems(briefing.items, {
		category: ticket.category,
		lineItemNames: lineItemLabels(order?.lineItems ?? []),
	});
	if (!facts.length) return;

	const thread = await threadText(ticket.gmailThreadId);
	const [latestEmail] = await db
		.select({ subject: emails.subject })
		.from(emails)
		.where(eq(emails.gmailThreadId, ticket.gmailThreadId))
		.orderBy(desc(emails.receivedAt))
		.limit(1);

	const written = await draftReplyFromBriefing({
		category: ticket.category,
		order,
		customerName: ticket.customerName,
		customerEmail: ticket.customerEmail,
		subject: latestEmail?.subject ?? null,
		threadText: thread,
	});
	if (!written) return;

	const now = new Date();
	if (draft && draft.draftedBy === "system") {
		await db
			.update(replies)
			.set({
				bodyText: written.body,
				originalBodyText: written.body,
				briefingId: written.briefingId,
				updatedAt: now,
			})
			.where(eq(replies.id, draft.id));
		return;
	}
	if (draft) return;

	await db.insert(replies).values({
		ticketId,
		actionId: pending && actionType ? pending.id : null,
		gmailThreadId: ticket.gmailThreadId,
		status: "draft",
		fromEmail: supportFromAddress().email,
		toEmail: ticket.customerEmail,
		subject: latestEmail?.subject ?? null,
		bodyText: written.body,
		originalBodyText: written.body,
		briefingId: written.briefingId,
		draftedBy: "system",
	});
}

async function loadOrder(orderId: string): Promise<ShopifyOrder | null> {
	try {
		return await getOrderById(orderId);
	} catch (err) {
		console.error("[briefing] order lookup failed:", err);
		return null;
	}
}

async function threadText(gmailThreadId: string): Promise<string> {
	const messages = await db
		.select({
			fromEmail: emails.fromEmail,
			fromName: emails.fromName,
			subject: emails.subject,
			bodyText: emails.bodyText,
			bodyHtml: emails.bodyHtml,
			receivedAt: emails.receivedAt,
		})
		.from(emails)
		.where(eq(emails.gmailThreadId, gmailThreadId))
		.orderBy(asc(emails.receivedAt));
	return messages
		.slice(-8)
		.map((message) => {
			const who = `${message.fromEmail}${message.fromName ? ` (${message.fromName})` : ""}`;
			const body = (
				emailBodyForTriage(message.bodyText, message.bodyHtml) ||
				"(no body text)"
			).slice(0, 2500);
			return [
				`[${message.receivedAt.toISOString()}] From: ${who}`,
				`Subject: ${message.subject ?? "(no subject)"}`,
				body,
			].join("\n");
		})
		.join("\n\n---\n\n");
}
