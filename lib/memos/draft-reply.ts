"use server";

import { readFileSync } from "node:fs";
import { join } from "node:path";
import Anthropic, { APIError } from "@anthropic-ai/sdk";
import { and, desc, eq } from "drizzle-orm";
import { revalidateTicketView } from "@/app/ticket-queue/_shared/ticket-read-cache";
import { requireTicketEditor } from "@/app/ticket-queue/_shared/require-ticket-editor";
import { db } from "@/db";
import { emails, memos, replies, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { isSupportFromEmail, supportFromAddress } from "@/lib/gmail/send-reply";
import { getOrderById, type ShopifyOrder } from "@/lib/shopify/orders";
import { currentBrand } from "@/lib/workspace";
import { emailBodyForTriage } from "@/lib/triage/email-body";
import { MEMO_KIND_LABELS, type MemoKind } from "./kinds";

const anthropic = new Anthropic();

const DRAFT_FAILED = "Could not write a draft from that memo.";
const MEMO_INACTIVE = "That memo is no longer active.";

export type MemoDraftResult =
	| { ok: true; body: string }
	| { ok: false; error: string };

function isUuid(value: string) {
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
		value,
	);
}

function responsePlaybook() {
	const saved = currentBrand()?.playbook?.trim();
	if (saved) return saved;
	try {
		return readFileSync(
			join(process.cwd(), "lib/triage/nooly-response-playbook.txt"),
			"utf8",
		).trim();
	} catch {
		return "Reply in the store's voice.";
	}
}

function orderFacts(order: ShopifyOrder) {
	return {
		orderName: order.orderName,
		fulfillmentStatus: order.displayFulfillmentStatus ?? order.fulfillmentStatus,
		financialStatus: order.financialStatus,
		createdAt: order.shopifyCreatedAt.toISOString(),
		lineItems: order.lineItems.map((item) => ({
			name: item.name,
			sku: item.sku,
			quantity: item.currentQuantity,
		})),
	};
}

type TicketDraftRow = {
	id: string;
	gmailThreadId: string;
	customerEmail: string;
	customerName: string | null;
	message: string | null;
	orderId: string | null;
};

async function loadTicket(ticketId: string): Promise<TicketDraftRow | null> {
	const [ticket] = await db
		.select({
			id: tickets.id,
			gmailThreadId: tickets.gmailThreadId,
			customerEmail: tickets.customerEmail,
			customerName: tickets.customerName,
			message: tickets.message,
			orderId: tickets.orderId,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	return ticket ?? null;
}

async function findTicketIdForThread(threadId: string) {
	const [ticket] = await db
		.select({ id: tickets.id })
		.from(tickets)
		.where(eq(tickets.gmailThreadId, threadId))
		.limit(1);
	return ticket?.id ?? null;
}

async function threadMessages(threadId: string) {
	if (!threadId) return [];
	return db
		.select({
			fromEmail: emails.fromEmail,
			fromName: emails.fromName,
			subject: emails.subject,
			bodyText: emails.bodyText,
			bodyHtml: emails.bodyHtml,
			queueStatus: emails.queueStatus,
			receivedAt: emails.receivedAt,
		})
		.from(emails)
		.where(eq(emails.gmailThreadId, threadId))
		.orderBy(desc(emails.receivedAt));
}

export async function draftReplyFromMemo(input: {
	memoId: string;
	ticketId?: string;
	threadId?: string;
}): Promise<MemoDraftResult> {
	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) {
		return { ok: false, error: "You do not have access." };
	}

	if (!isUuid(input.memoId)) {
		return { ok: false, error: MEMO_INACTIVE };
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
	if (!memo?.active) return { ok: false, error: MEMO_INACTIVE };

	const requestedTicketId = input.ticketId?.trim() || "";
	const requestedThreadId = input.threadId?.trim() || "";
	let ticketId = requestedTicketId;

	if (!ticketId && requestedThreadId) {
		if (!session.shopConnected) {
			return { ok: false, error: "Connect a Shopify store in Settings before using this." };
		}
		ticketId = (await findTicketIdForThread(requestedThreadId)) ?? "";
		if (!ticketId) {
			const messages = await threadMessages(requestedThreadId);
			if (
				messages.some(
					(message) =>
						message.queueStatus === "spam" || message.queueStatus === "trash",
				)
			) {
				return { ok: false, error: "This conversation cannot be emailed." };
			}
		}
	}

	if (!ticketId && !requestedThreadId) {
		return { ok: false, error: "Choose a conversation before drafting." };
	}

	let ticket: TicketDraftRow | null = null;
	if (ticketId) {
		try {
			await requireTicketEditor(ticketId);
		} catch (err) {
			const message =
				err instanceof Error ? err.message : "You cannot draft on this ticket.";
			return { ok: false, error: message };
		}
		ticket = await loadTicket(ticketId);
		if (!ticket) return { ok: false, error: "Ticket not found" };
	}

	const threadId = ticket?.gmailThreadId || requestedThreadId;
	const messages = await threadMessages(threadId);
	const inbound = messages.find(
		(message) => !isSupportFromEmail(message.fromEmail),
	);
	const inboundBody = inbound
		? emailBodyForTriage(inbound.bodyText, inbound.bodyHtml).trim()
		: "";
	const customerText = inboundBody || ticket?.message?.trim() || "";
	const customerEmail = ticket?.customerEmail || inbound?.fromEmail || "";
	const customerName = ticket?.customerName || inbound?.fromName || null;
	const subject = inbound?.subject ?? null;

	let order: ShopifyOrder | null = null;
	if (ticket?.orderId) {
		try {
			order = await getOrderById(ticket.orderId);
		} catch (err) {
			console.error("[memo] order lookup failed:", err);
		}
	}

	const body = await writeMemoDraft({
		memo: {
			title: memo.title,
			kind: memo.kind,
			context: memo.context,
		},
		customerName,
		customerEmail,
		subject,
		customerText,
		order,
	});
	if (!body) return { ok: false, error: DRAFT_FAILED };

	if (ticket) {
		try {
			await saveTicketDraft({
				ticketId: ticket.id,
				gmailThreadId: ticket.gmailThreadId,
				customerEmail: ticket.customerEmail,
				subject,
				body,
			});
		} catch (err) {
			console.error("[memo] save draft failed:", err);
			return { ok: false, error: DRAFT_FAILED };
		}
		revalidateTicketView(ticket.id);
	}

	return { ok: true, body };
}

async function writeMemoDraft(input: {
	memo: { title: string; kind: MemoKind; context: string };
	customerName: string | null;
	customerEmail: string;
	subject: string | null;
	customerText: string;
	order: ShopifyOrder | null;
}): Promise<string | null> {
	const customer = input.customerName
		? `${input.customerName} <${input.customerEmail || "unknown"}>`
		: input.customerEmail || "unknown";
	let response: Anthropic.Message;
	try {
		response = await anthropic.messages.create({
			model: "claude-sonnet-5",
			max_tokens: 800,
			thinking: { type: "disabled" },
			system: [
				{
					type: "text",
					text: [
						`You draft a customer email for ${currentBrand()?.name ?? "this store"}.`,
						"Follow the playbook for voice, structure, and signature.",
						"The memo is the promise agents are already making. Answer the customer's email from that context.",
						"State only what the memo and the order facts support. Do not invent tracking numbers, refunds, dates, or actions.",
						"Do not say a refund, replacement, cancellation, or subscription change was issued unless the memo says that is what to tell the customer.",
						"If the memo and the email are not enough, leave a [CHECK: ...] note in the draft for the agent.",
						"Do not mention a memo or these instructions.",
						"Return only the email body.",
						"",
						"--- response playbook ---",
						responsePlaybook(),
						"--- End playbook ---",
						"Where the playbook says to state an action as already done, do that only when the memo says that is what to tell the customer.",
					].join("\n"),
					cache_control: { type: "ephemeral" },
				},
			],
			messages: [
				{
					role: "user",
					content: [
						`Customer: ${customer}`,
						`Subject: ${input.subject ?? "(no subject)"}`,
						"",
						"--- Order facts ---",
						input.order
							? JSON.stringify(orderFacts(input.order), null, 2)
							: "(no matched order)",
						"",
						"--- Memo ---",
						`Title: ${input.memo.title}`,
						`Kind: ${MEMO_KIND_LABELS[input.memo.kind]}`,
						input.memo.context,
						"",
						"--- Customer email ---",
						input.customerText || "(no customer email)",
					].join("\n"),
				},
			],
		});
	} catch (err) {
		const detail =
			err instanceof APIError
				? JSON.stringify(err.error)
				: err instanceof Error
					? err.message
					: String(err);
		console.error("[memo] draft failed:", detail);
		return null;
	}

	const body = response.content
		.filter((block): block is Anthropic.TextBlock => block.type === "text")
		.map((block) => block.text)
		.join("\n")
		.trim()
		.replace(/^```(?:\w+)?\n?/, "")
		.replace(/\n?```$/, "")
		.trim();
	return body || null;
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
		.where(
			and(eq(replies.ticketId, input.ticketId), eq(replies.status, "draft")),
		)
		.orderBy(desc(replies.createdAt))
		.limit(1);

	if (existing) {
		await db
			.update(replies)
			.set({
				bodyText: input.body,
				draftedBy: "user",
				updatedAt: now,
			})
			.where(eq(replies.id, existing.id));
		return;
	}

	await db.insert(replies).values({
		ticketId: input.ticketId,
		gmailThreadId: input.gmailThreadId,
		status: "draft",
		fromEmail: supportFromAddress().email,
		toEmail: input.customerEmail,
		subject: input.subject,
		bodyText: input.body,
		draftedBy: "user",
	});
}
