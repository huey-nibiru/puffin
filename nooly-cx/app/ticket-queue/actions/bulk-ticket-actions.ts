"use server";

import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { attachments, auditLog, emails, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { findCustomerByEmail } from "@/lib/shopify/customers";
import { customerIdentityForEmail } from "@/lib/triage/contact-form";
import { findCandidateOrders } from "@/lib/triage/find-candidate-orders";
import { promoteEmailToTicket } from "@/lib/triage/promote-email-to-ticket";
import { assignTicket } from "./assign-ticket";
import { revalidateTicketView } from "../_shared/ticket-read-cache";
import {
	setTicketStatus,
	type TicketStatusAction,
} from "./update-ticket-status";
import { writeTicketRemark } from "./write-ticket-remark";

const TICKET_UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BATCH = 100;
const THREAD_ID_RE = /^[A-Za-z0-9_-]{1,255}$/;

const STATUSES = ["open", "snoozed", "closed", "spam", "trash"] as const;

export type BulkTicketResult = {
	ok: boolean;
	updated: number;
	failed: number;
	error: string | null;
};

function ticketIds(ids: string[]): string[] {
	return [...new Set(ids.filter((id) => TICKET_UUID_RE.test(id)))].slice(0, MAX_BATCH);
}

function threadIds(ids: string[]): string[] {
	return [...new Set(ids.filter((id) => THREAD_ID_RE.test(id)))].slice(0, MAX_BATCH);
}

export async function bulkAssignTickets(
	ids: string[],
	userId: string | null,
): Promise<BulkTicketResult> {
	const tickets = ticketIds(ids);
	if (tickets.length === 0) {
		return { ok: false, updated: 0, failed: 0, error: "Select a ticket first." };
	}
	if (userId !== null && !TICKET_UUID_RE.test(userId)) {
		return { ok: false, updated: 0, failed: 0, error: "That teammate can't be assigned." };
	}

	let updated = 0;
	let error: string | null = null;
	for (const ticketId of tickets) {
		const result = await assignTicket(ticketId, userId);
		if (result.ok) updated += 1;
		else if (!error) error = result.error;
	}
	revalidatePath("/main");
	return {
		ok: updated > 0,
		updated,
		failed: tickets.length - updated,
		error,
	};
}

export async function bulkSetTicketStatus(
	ids: string[],
	status: string,
): Promise<BulkTicketResult> {
	const tickets = ticketIds(ids);
	if (tickets.length === 0) {
		return { ok: false, updated: 0, failed: 0, error: "Select a ticket first." };
	}
	if (!(STATUSES as readonly string[]).includes(status)) {
		return { ok: false, updated: 0, failed: 0, error: "That status is not available." };
	}

	let updated = 0;
	let error: string | null = null;
	for (const ticketId of tickets) {
		const result = await setTicketStatus(ticketId, status as TicketStatusAction);
		if (result.ok) updated += 1;
		else if (!error) error = result.error;
	}
	revalidatePath("/main");
	return {
		ok: updated > 0,
		updated,
		failed: tickets.length - updated,
		error,
	};
}

/**
 * Opens tickets for selected Gmail threads that are not already tickets.
 * Looks up each sender in Shopify and attaches the best order candidate.
 */
export async function bulkOpenNewTickets(
	gmailThreadIds: string[],
): Promise<BulkTicketResult> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}

	const threads = threadIds(gmailThreadIds);
	if (threads.length === 0) {
		return {
			ok: false,
			updated: 0,
			failed: 0,
			error: "Select an email that isn't a ticket yet.",
		};
	}

	let updated = 0;
	let error: string | null = null;
	for (const threadId of threads) {
		const result = await openTicketFromThread(threadId, session.user.id);
		if (result.ok) updated += 1;
		else if (!error) error = result.error;
	}

	revalidatePath("/main");
	return {
		ok: updated > 0,
		updated,
		failed: threads.length - updated,
		error,
	};
}

async function openTicketFromThread(
	threadId: string,
	actorId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
	const [latest] = await db
		.select()
		.from(emails)
		.where(eq(emails.gmailThreadId, threadId))
		.orderBy(desc(emails.receivedAt))
		.limit(1);

	if (!latest) {
		return { ok: false, error: "That conversation could not be found." };
	}

	const [existingTicket] = await db
		.select({ id: tickets.id })
		.from(tickets)
		.where(eq(tickets.gmailThreadId, threadId))
		.limit(1);

	const [linkedEmail] = await db
		.select({ ticketId: emails.ticketId })
		.from(emails)
		.where(
			and(eq(emails.gmailThreadId, threadId), isNotNull(emails.ticketId)),
		)
		.limit(1);

	if (existingTicket || latest.ticketId || linkedEmail?.ticketId) {
		return { ok: false, error: "That conversation is already a ticket." };
	}

	const customer = customerIdentityForEmail(latest);
	const [shopifyCustomer, candidates] = await Promise.all([
		findCustomerByEmail(customer.email).catch(() => null),
		findCandidateOrders(latest),
	]);

	const bestOrderId =
		latest.candidateOrderId?.trim() ||
		candidates[0]?.shopifyOrderId ||
		null;
	const orderMatchConfidence =
		latest.orderMatchConfidence ??
		(bestOrderId
			? candidates.length === 1
				? "0.900"
				: "0.700"
			: null);

	if (
		bestOrderId &&
		(latest.candidateOrderId !== bestOrderId ||
			latest.orderMatchConfidence !== orderMatchConfidence)
	) {
		await db
			.update(emails)
			.set({
				candidateOrderId: bestOrderId,
				orderMatchConfidence,
				updatedAt: new Date(),
			})
			.where(eq(emails.id, latest.id));
	}

	let ticket;
	try {
		ticket = await promoteEmailToTicket(latest.id);
	} catch (err) {
		console.error("[bulk-open-ticket]", threadId, err);
		return {
			ok: false,
			error: "Couldn't open a ticket for that conversation.",
		};
	}

	const now = new Date();
	const shopifyCustomerEmail = shopifyCustomer ? customer.email : null;
	const nextOrderId = ticket.orderId ?? bestOrderId;

	if (
		shopifyCustomerEmail ||
		(nextOrderId && nextOrderId !== ticket.orderId)
	) {
		await db
			.update(tickets)
			.set({
				...(shopifyCustomerEmail
					? { shopifyCustomerEmail }
					: {}),
				...(nextOrderId && !ticket.orderId
					? {
							orderId: nextOrderId,
							orderMatchConfidence:
								orderMatchConfidence ?? ticket.orderMatchConfidence,
						}
					: {}),
				updatedAt: now,
			})
			.where(eq(tickets.id, ticket.id));
	}

	// Link every message in the thread so the conversation stays together.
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

	const orderLabel = candidates[0]?.orderName ?? nextOrderId;
	const customerNote = shopifyCustomer
		? `Shopify customer found (${customer.email}).`
		: `No Shopify customer for ${customer.email}.`;
	const orderNote = nextOrderId
		? ` Order history loaded; linked ${orderLabel}.`
		: candidates.length > 0
			? ` Order history loaded (${candidates.length}).`
			: " No Shopify orders found.";

	await writeTicketRemark(
		ticket.id,
		actorId,
		`Opened as a new ticket from email. ${customerNote}${orderNote}`,
		now,
	);
	await db.insert(auditLog).values({
		entityType: "ticket",
		entityId: ticket.id,
		event: "ticket.opened_from_email",
		actorType: "user",
		actorId,
		metadata: {
			source: "bulk_open_new_ticket",
			gmailThreadId: threadId,
			originatingEmailId: latest.id,
			shopifyCustomerFound: Boolean(shopifyCustomer),
			shopifyCustomerEmail,
			orderId: nextOrderId,
			orderCount: candidates.length,
		},
	});

	revalidateTicketView(ticket.id);
	return { ok: true };
}
