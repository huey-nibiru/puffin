import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { attachments, auditLog, emails, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { recordRemainingTicketEmails } from "@/lib/customer-context/record";
import { findCustomerByEmail } from "@/lib/shopify/customers";
import { findOrdersByEmail } from "@/lib/shopify/orders";
import { customerIdentityForEmail } from "@/lib/triage/contact-form";
import { matchTicketOrderFromHistory } from "@/lib/triage/match-ticket-order";
import { promoteEmailToTicket } from "@/lib/triage/promote-email-to-ticket";
import {
	invalidateTicketReadCache,
	revalidateTicketView,
} from "../_shared/ticket-read-cache";
import { writeTicketRemark } from "../actions/write-ticket-remark";

const THREAD_ID_RE = /^[A-Za-z0-9_-]{1,255}$/;
const NO_ORDER_MATCH = "0.000";

export type OpenConversationTicketResult =
	| { ok: true; ticketId: string; created: boolean }
	| { ok: false; error: string };

/**
 * Open a conversation as a ticket if needed, then match the sender to a
 * Shopify customer and, when a profile exists, to an order.
 */
export async function ensureConversationTicket(
	threadId: string,
	options: {
		ifExists?: "error" | "reuse";
		source?: string;
		revalidate?: boolean;
	} = {},
): Promise<OpenConversationTicketResult> {
	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) {
		return { ok: false, error: "Unauthorized" };
	}
	if (!THREAD_ID_RE.test(threadId)) {
		return { ok: false, error: "That conversation could not be found." };
	}

	const opened = await openTicketFromThread(
		threadId,
		session.user.id,
		options,
	);
	if (!opened.ok) return opened;

	await resolveTicketRecords(opened.ticketId);
	if (options.revalidate === false) {
		invalidateTicketReadCache(opened.ticketId);
	} else {
		revalidateTicketView(opened.ticketId);
	}
	return opened;
}

export async function openTicketFromThread(
	threadId: string,
	actorId: string,
	options: { ifExists?: "error" | "reuse"; source?: string } = {},
): Promise<OpenConversationTicketResult> {
	const [latest] = await db
		.select()
		.from(emails)
		.where(eq(emails.gmailThreadId, threadId))
		.orderBy(desc(emails.receivedAt))
		.limit(1);

	if (!latest) {
		return { ok: false, error: "That conversation could not be found." };
	}

	const existingId = await existingTicketIdForThread(threadId, latest.ticketId);
	if (existingId) {
		if (options.ifExists === "reuse") {
			return { ok: true, ticketId: existingId, created: false };
		}
		return { ok: false, error: "That conversation is already a ticket." };
	}

	let ticket;
	try {
		ticket = await promoteEmailToTicket(latest.id, {
			orderId: null,
			orderMatchConfidence: null,
			source: options.source ?? "open_conversation",
		});
	} catch (err) {
		console.error("[open-conversation-ticket]", threadId, err);
		return {
			ok: false,
			error: "Couldn't open a ticket for that conversation.",
		};
	}

	const now = new Date();
	const unlinked = await db
		.select({ id: emails.id })
		.from(emails)
		.where(eq(emails.gmailThreadId, threadId));
	const emailIds = unlinked.map((row) => row.id);
	if (emailIds.length > 0) {
		await db
			.update(emails)
			.set({
				ticketId: ticket.id,
				classificationStatus: "linked_to_ticket",
				ignoreReason: null,
				updatedAt: now,
			})
			.where(inArray(emails.id, emailIds));
		await db
			.update(attachments)
			.set({ ticketId: ticket.id })
			.where(inArray(attachments.emailId, emailIds));
	}

	await recordRemainingTicketEmails({
		ticketId: ticket.id,
		originEmailId: latest.id,
		customerEmail: ticket.customerEmail,
		category: ticket.category,
	});

	await writeTicketRemark(
		ticket.id,
		actorId,
		"Opened as a new ticket from email.",
		now,
	);
	await db.insert(auditLog).values({
		entityType: "ticket",
		entityId: ticket.id,
		event: "ticket.opened_from_email",
		actorType: "user",
		actorId,
		metadata: {
			source: options.source ?? "open_conversation",
			gmailThreadId: threadId,
			originatingEmailId: latest.id,
		},
	});

	return { ok: true, ticketId: ticket.id, created: true };
}

/**
 * Match ticket data from the customer email first. Order lookup runs only
 * after a Shopify customer profile is found.
 */
export async function resolveTicketRecords(ticketId: string): Promise<void> {
	const [ticket] = await db
		.select()
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	if (!ticket) return;

	const threadEmails = await db
		.select({
			id: emails.id,
			fromEmail: emails.fromEmail,
			fromName: emails.fromName,
			subject: emails.subject,
			bodyText: emails.bodyText,
			bodyHtml: emails.bodyHtml,
			receivedAt: emails.receivedAt,
		})
		.from(emails)
		.where(eq(emails.gmailThreadId, ticket.gmailThreadId))
		.orderBy(asc(emails.receivedAt));

	const origin = threadEmails[0];
	const identity = origin
		? customerIdentityForEmail(origin)
		: {
				email: ticket.customerEmail.trim().toLowerCase(),
				name: ticket.customerName,
			};
	const lookupEmail =
		ticket.shopifyCustomerEmail?.trim().toLowerCase() ||
		identity.email ||
		ticket.customerEmail.trim().toLowerCase();

	const shopifyCustomer = lookupEmail
		? await findCustomerByEmail(lookupEmail).catch(() => null)
		: null;

	if (!shopifyCustomer) {
		return;
	}

	const now = new Date();
	const shopifyCustomerEmail = lookupEmail;
	if (ticket.shopifyCustomerEmail?.trim().toLowerCase() !== shopifyCustomerEmail) {
		await db
			.update(tickets)
			.set({
				shopifyCustomerEmail,
				updatedAt: now,
			})
			.where(eq(tickets.id, ticket.id));
	}

	if (ticket.orderId?.trim()) return;
	if (
		ticket.orderMatchConfidence != null &&
		Number(ticket.orderMatchConfidence) === 0
	) {
		return;
	}

	const orders = await findOrdersByEmail(shopifyCustomerEmail, {
		first: 50,
		detail: "history",
	}).catch((err) => {
		console.error("[open-conversation-ticket] order history failed:", err);
		return [];
	});

	if (orders.length === 0) {
		await db
			.update(tickets)
			.set({
				orderMatchConfidence: NO_ORDER_MATCH,
				updatedAt: new Date(),
			})
			.where(eq(tickets.id, ticket.id));
		return;
	}

	const match = await matchTicketOrderFromHistory({
		customerEmail: shopifyCustomerEmail,
		customerName: ticket.customerName ?? identity.name,
		messages: threadEmails,
		orders,
	});

	if (match.orderId) {
		const matched = orders.find((order) => order.shopifyOrderId === match.orderId);
		const confidence = (match.confidence ?? 0.8).toFixed(3);
		await db
			.update(emails)
			.set({
				candidateOrderId: match.orderId,
				orderMatchConfidence: confidence,
				updatedAt: new Date(),
			})
			.where(eq(emails.gmailThreadId, ticket.gmailThreadId));
		await db
			.update(tickets)
			.set({
				orderId: match.orderId,
				orderMatchConfidence: confidence,
				updatedAt: new Date(),
			})
			.where(eq(tickets.id, ticket.id));
		await db.insert(auditLog).values({
			entityType: "ticket",
			entityId: ticket.id,
			event: "ticket.order_linked",
			actorType: "system",
			metadata: {
				source: "anthropic_order_match",
				orderId: match.orderId,
				orderName: matched?.orderName ?? null,
				reasoning: match.reasoning,
			},
		});
		return;
	}

	// A completed scan with no match is stored so later opens skip Anthropic.
	// Matcher failures leave confidence null so the next open can retry.
	if (match.reasoning === null) return;

	await db
		.update(tickets)
		.set({
			orderMatchConfidence: NO_ORDER_MATCH,
			updatedAt: new Date(),
		})
		.where(eq(tickets.id, ticket.id));
}

async function existingTicketIdForThread(
	threadId: string,
	latestTicketId: string | null,
): Promise<string | null> {
	const [existingTicket] = await db
		.select({ id: tickets.id })
		.from(tickets)
		.where(eq(tickets.gmailThreadId, threadId))
		.limit(1);

	const [linkedEmail] = await db
		.select({ ticketId: emails.ticketId })
		.from(emails)
		.where(and(eq(emails.gmailThreadId, threadId), isNotNull(emails.ticketId)))
		.limit(1);

	return existingTicket?.id ?? latestTicketId ?? linkedEmail?.ticketId ?? null;
}
