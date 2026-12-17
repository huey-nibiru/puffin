"use server";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { emails, memos, replies, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { SUPPORT_FROM_EMAIL } from "@/lib/gmail/send-reply";
import { writeMemoReply } from "@/lib/memos/draft-reply";
import { isMemoKind } from "@/lib/memos/types";
import { getOrderById } from "@/lib/shopify/orders";
import { emailBodyForTriage } from "@/lib/triage/email-body";
import { assertTicketEditor } from "../_shared/require-ticket-editor";
import { revalidateTicketView } from "../_shared/ticket-read-cache";

export type DraftReplyFromMemoResult =
	| { ok: true; body: string }
	| { ok: false; error: string };

export async function draftReplyFromMemo(input: {
	memoId: string;
	ticketId?: string;
	threadId?: string;
}): Promise<DraftReplyFromMemoResult> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		return { ok: false, error: "Unauthorized" };
	}

	const ticketId = input.ticketId?.trim() ?? "";
	const threadId = input.threadId?.trim() ?? "";
	if (ticketId) {
		const access = await assertTicketEditor(ticketId);
		if (!access.ok) return access;
	} else if (!threadId) {
		return { ok: false, error: "Conversation not found." };
	} else if (session.role !== "admin" && session.role !== "agent") {
		return { ok: false, error: "Unauthorized" };
	}

	const [memo] = await db
		.select({
			id: memos.id,
			title: memos.title,
			kind: memos.kind,
			context: memos.context,
			active: memos.active,
		})
		.from(memos)
		.where(eq(memos.id, input.memoId))
		.limit(1);
	if (!memo || !memo.active || !isMemoKind(memo.kind)) {
		return { ok: false, error: "That memo is no longer active." };
	}

	let gmailThreadId = threadId;
	let customerName: string | null = null;
	let customerEmail = "";
	let fallbackMessage: string | null = null;
	let orderId: string | null = null;

	if (ticketId) {
		const [ticket] = await db
			.select({
				gmailThreadId: tickets.gmailThreadId,
				customerName: tickets.customerName,
				customerEmail: tickets.customerEmail,
				message: tickets.message,
				orderId: tickets.orderId,
			})
			.from(tickets)
			.where(eq(tickets.id, ticketId))
			.limit(1);
		if (!ticket) return { ok: false, error: "Ticket not found." };
		gmailThreadId = gmailThreadId || ticket.gmailThreadId;
		customerName = ticket.customerName;
		customerEmail = ticket.customerEmail;
		fallbackMessage = ticket.message;
		orderId = ticket.orderId;
	}

	const [latest] = gmailThreadId
		? await db
				.select({
					fromEmail: emails.fromEmail,
					fromName: emails.fromName,
					subject: emails.subject,
					bodyText: emails.bodyText,
					bodyHtml: emails.bodyHtml,
				})
				.from(emails)
				.where(eq(emails.gmailThreadId, gmailThreadId))
				.orderBy(desc(emails.receivedAt))
				.limit(1)
		: [];

	const emailBody = (
		latest
			? emailBodyForTriage(latest.bodyText, latest.bodyHtml)
			: (fallbackMessage ?? "")
	).trim();
	if (!emailBody) {
		return { ok: false, error: "This email has no message to answer." };
	}
	if (!customerEmail && latest) customerEmail = latest.fromEmail;
	if (!customerName && latest?.fromName) customerName = latest.fromName;

	let orderFacts: Parameters<typeof writeMemoReply>[0]["orderFacts"] = null;
	if (orderId) {
		try {
			const order = await getOrderById(orderId);
			if (order) {
				orderFacts = {
					orderName: order.orderName,
					fulfillmentStatus: order.displayFulfillmentStatus,
					financialStatus: order.financialStatus,
					createdAt: order.shopifyCreatedAt.toISOString(),
					lineItems: order.lineItems.map((item) => ({
						name: item.name,
						sku: item.sku,
						quantity: item.currentQuantity,
					})),
				};
			}
		} catch (err) {
			console.error("[memo] order lookup failed:", err);
		}
	}

	let body: string;
	try {
		body = await writeMemoReply({
			memo: { title: memo.title, kind: memo.kind, context: memo.context },
			customerName,
			customerEmail,
			subject: latest?.subject ?? null,
			emailBody,
			orderFacts,
		});
	} catch (err) {
		console.error("[memo] draft failed:", err);
		return { ok: false, error: "Could not write a draft from that memo." };
	}

	if (ticketId) {
		await saveTicketDraft({
			ticketId,
			gmailThreadId,
			customerEmail,
			subject: latest?.subject ?? null,
			body,
		});
		revalidateTicketView(ticketId);
	}

	return { ok: true, body };
}

async function saveTicketDraft(input: {
	ticketId: string;
	gmailThreadId: string;
	customerEmail: string;
	subject: string | null;
	body: string;
}) {
	const now = new Date();
	const [existing] = await db
		.select({ id: replies.id })
		.from(replies)
		.where(and(eq(replies.ticketId, input.ticketId), eq(replies.status, "draft")))
		.orderBy(desc(replies.createdAt))
		.limit(1);

	if (existing) {
		await db
			.update(replies)
			.set({ bodyText: input.body, draftedBy: "user", updatedAt: now })
			.where(eq(replies.id, existing.id));
		return;
	}
	if (!input.customerEmail) return;

	await db.insert(replies).values({
		ticketId: input.ticketId,
		gmailThreadId: input.gmailThreadId || null,
		status: "draft",
		fromEmail: SUPPORT_FROM_EMAIL,
		toEmail: input.customerEmail,
		subject: input.subject,
		bodyText: input.body,
		draftedBy: "user",
	});
}
