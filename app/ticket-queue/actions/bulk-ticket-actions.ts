"use server";

import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { attachments, auditLog, emails, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { findCustomerByEmail } from "@/lib/shopify/customers";
import { customerIdentityForEmail } from "@/lib/triage/contact-form";
import { findCandidateOrders } from "@/lib/triage/find-candidate-orders";
import { markGmailThreadRead } from "@/lib/gmail/mark-read";
import { promoteEmailToTicket } from "@/lib/triage/promote-email-to-ticket";
import { recordRemainingTicketEmails } from "@/lib/customer-context/record";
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
	/** Gmail threads whose section actually changed. */
	movedThreadIds?: string[];
};

function ticketIds(ids: string[]): string[] {
	return [...new Set(ids.filter((id) => TICKET_UUID_RE.test(id)))].slice(
		0,
		MAX_BATCH,
	);
}

function threadIds(ids: string[]): string[] {
	return [...new Set(ids.filter((id) => THREAD_ID_RE.test(id)))].slice(
		0,
		MAX_BATCH,
	);
}

export async function bulkAssignTickets(
	ids: string[],
	userId: string | null,
): Promise<BulkTicketResult> {
	const tickets = ticketIds(ids);
	if (tickets.length === 0) {
		return {
			ok: false,
			updated: 0,
			failed: 0,
			error: "Select a ticket first.",
		};
	}
	if (userId !== null && !TICKET_UUID_RE.test(userId)) {
		return {
			ok: false,
			updated: 0,
			failed: 0,
			error: "That teammate can't be assigned.",
		};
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

/**
 * Sets status on existing tickets. Emails that are not tickets are filed
 * into that section without opening a ticket.
 */
export async function bulkSetTicketStatus(
	ids: string[],
	status: string,
	gmailThreadIds: string[] = [],
): Promise<BulkTicketResult> {
	const knownTickets = ticketIds(ids);
	const threads = threadIds(gmailThreadIds);
	if (knownTickets.length === 0 && threads.length === 0) {
		return {
			ok: false,
			updated: 0,
			failed: 0,
			error: "Select a conversation first.",
		};
	}
	if (!(STATUSES as readonly string[]).includes(status)) {
		return {
			ok: false,
			updated: 0,
			failed: 0,
			error: "That status is not available.",
		};
	}

	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) {
		throw new Error("Unauthorized");
	}

	let updated = 0;
	let error: string | null = null;
	const movedThreadIds: string[] = [];
	if (knownTickets.length > 0) {
		const rows = await db
			.select({ id: tickets.id, gmailThreadId: tickets.gmailThreadId })
			.from(tickets)
			.where(inArray(tickets.id, knownTickets));
		const threadByTicket = new Map(
			rows.map((row) => [row.id, row.gmailThreadId]),
		);
		for (const ticketId of knownTickets) {
			const result = await setTicketStatus(
				ticketId,
				status as TicketStatusAction,
			);
			if (result.ok) {
				updated += 1;
				const threadId = threadByTicket.get(ticketId);
				if (threadId) movedThreadIds.push(threadId);
			} else if (!error) error = result.error;
		}
	}
	const filed = await fileEmailThreads(
		threads,
		status as TicketStatusAction,
		session.user.id,
	);
	updated += filed.updated;
	if (!error && filed.error) error = filed.error;
	movedThreadIds.push(...filed.movedThreadIds);
	revalidatePath("/main");
	const attempted = knownTickets.length + threads.length;
	return {
		ok: updated > 0,
		updated,
		failed: attempted - updated,
		error,
		movedThreadIds,
	};
}

/** Gives one conversation a status. Existing tickets are updated; other mail is filed as-is. */
export async function applyConversationStatus(
	status: string,
	target: { ticketId?: string | null; gmailThreadId?: string | null },
): Promise<
	{ ok: true; ticketId: string | null } | { ok: false; error: string }
> {
	if (!(STATUSES as readonly string[]).includes(status)) {
		return { ok: false, error: "That status is not available." };
	}

	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) {
		throw new Error("Unauthorized");
	}

	const ticketId =
		target.ticketId && TICKET_UUID_RE.test(target.ticketId)
			? target.ticketId
			: null;
	if (ticketId) {
		const result = await setTicketStatus(
			ticketId,
			status as TicketStatusAction,
		);
		if (!result.ok) return result;
		revalidatePath("/main");
		return { ok: true, ticketId };
	}

	const threadId =
		target.gmailThreadId && THREAD_ID_RE.test(target.gmailThreadId)
			? target.gmailThreadId
			: null;
	if (!threadId) {
		return { ok: false, error: "That conversation could not be found." };
	}
	const filed = await assignEmailThreadStatus(
		threadId,
		status as TicketStatusAction,
		session.user.id,
	);
	if (!filed.ok) return filed;
	revalidatePath("/main");
	return filed;
}

/**
 * Opens tickets for selected Gmail threads that are not already tickets.
 * Looks up each sender in Shopify and attaches the best order candidate.
 */
export async function bulkOpenNewTickets(
	gmailThreadIds: string[],
): Promise<BulkTicketResult> {
	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) {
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

/**
 * Files conversations that are not tickets into a section in one write.
 * A thread that already has a ticket follows the ticket status instead.
 */
async function fileEmailThreads(
	threadIds: string[],
	status: TicketStatusAction,
	actorId: string,
): Promise<{
	updated: number;
	failed: number;
	error: string | null;
	movedThreadIds: string[];
}> {
	const movedThreadIds: string[] = [];
	if (threadIds.length === 0) {
		return { updated: 0, failed: 0, error: null, movedThreadIds };
	}

	const existing = await db
		.select({ id: tickets.id, gmailThreadId: tickets.gmailThreadId })
		.from(tickets)
		.where(inArray(tickets.gmailThreadId, threadIds));
	const ticketThreads = new Set(
		existing
			.map((row) => row.gmailThreadId)
			.filter((id): id is string => Boolean(id)),
	);

	let updated = 0;
	let error: string | null = null;
	for (const ticket of existing) {
		const result = await setTicketStatus(ticket.id, status);
		if (result.ok) {
			updated += 1;
			if (ticket.gmailThreadId) movedThreadIds.push(ticket.gmailThreadId);
		} else if (!error) error = result.error;
	}

	const plain = threadIds.filter((id) => !ticketThreads.has(id));
	if (plain.length === 0) {
		return {
			updated,
			failed: threadIds.length - updated,
			error,
			movedThreadIds,
		};
	}

	const latest = await db
		.selectDistinctOn([emails.gmailThreadId], {
			id: emails.id,
			threadId: emails.gmailThreadId,
		})
		.from(emails)
		.where(inArray(emails.gmailThreadId, plain))
		.orderBy(emails.gmailThreadId, desc(emails.receivedAt));
	const found = [
		...new Map(latest.map((row) => [row.threadId, row.id])).entries(),
	];
	const foundIds = found.map(([threadId]) => threadId);
	if (foundIds.length > 0) {
		const now = new Date();
		await db
			.update(emails)
			.set({ queueStatus: status, updatedAt: now })
			.where(inArray(emails.gmailThreadId, foundIds));
		await db.insert(auditLog).values(
			found.map(([threadId, emailId]) => ({
				entityType: "email" as const,
				entityId: emailId,
				event: "email.status_set",
				actorType: "user" as const,
				actorId,
				metadata: { status, gmailThreadId: threadId },
			})),
		);
		if (status === "spam") {
			await Promise.all(foundIds.map((threadId) => markGmailThreadRead(threadId)));
		}
		updated += foundIds.length;
		movedThreadIds.push(...foundIds);
	}
	if (foundIds.length < plain.length && !error) {
		error = "That conversation could not be found.";
	}

	return {
		updated,
		failed: threadIds.length - updated,
		error,
		movedThreadIds,
	};
}

async function assignEmailThreadStatus(
	threadId: string,
	status: TicketStatusAction,
	actorId: string,
): Promise<
	{ ok: true; ticketId: string | null } | { ok: false; error: string }
> {
	const [existingTicket] = await db
		.select({ id: tickets.id })
		.from(tickets)
		.where(eq(tickets.gmailThreadId, threadId))
		.limit(1);
	if (existingTicket) {
		const result = await setTicketStatus(existingTicket.id, status);
		if (!result.ok) return result;
		return { ok: true, ticketId: existingTicket.id };
	}

	const [latest] = await db
		.select({ id: emails.id })
		.from(emails)
		.where(eq(emails.gmailThreadId, threadId))
		.orderBy(desc(emails.receivedAt))
		.limit(1);
	if (!latest) {
		return { ok: false, error: "That conversation could not be found." };
	}

	const now = new Date();
	await db
		.update(emails)
		.set({ queueStatus: status, updatedAt: now })
		.where(eq(emails.gmailThreadId, threadId));
	await db.insert(auditLog).values({
		entityType: "email",
		entityId: latest.id,
		event: "email.status_set",
		actorType: "user",
		actorId,
		metadata: { status, gmailThreadId: threadId },
	});
	if (status === "spam") {
		await markGmailThreadRead(threadId);
	}
	return { ok: true, ticketId: null };
}

async function openTicketFromThread(
	threadId: string,
	actorId: string,
	options: { ifExists?: "error" | "reuse" } = {},
): Promise<{ ok: true; ticketId: string } | { ok: false; error: string }> {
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
		.where(and(eq(emails.gmailThreadId, threadId), isNotNull(emails.ticketId)))
		.limit(1);

	const existingId =
		existingTicket?.id ?? latest.ticketId ?? linkedEmail?.ticketId ?? null;
	if (existingId) {
		if (options.ifExists === "reuse") return { ok: true, ticketId: existingId };
		return { ok: false, error: "That conversation is already a ticket." };
	}

	const customer = customerIdentityForEmail(latest);
	const [shopifyCustomer, candidates] = await Promise.all([
		findCustomerByEmail(customer.email).catch(() => null),
		findCandidateOrders(latest),
	]);

	const bestOrderId =
		latest.candidateOrderId?.trim() || candidates[0]?.shopifyOrderId || null;
	const orderMatchConfidence =
		latest.orderMatchConfidence ??
		(bestOrderId ? (candidates.length === 1 ? "0.900" : "0.700") : null);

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

	if (shopifyCustomerEmail || (nextOrderId && nextOrderId !== ticket.orderId)) {
		await db
			.update(tickets)
			.set({
				...(shopifyCustomerEmail ? { shopifyCustomerEmail } : {}),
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

	await recordRemainingTicketEmails({
		ticketId: ticket.id,
		originEmailId: latest.id,
		customerEmail: ticket.customerEmail,
		category: ticket.category,
	});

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
	return { ok: true, ticketId: ticket.id };
}
