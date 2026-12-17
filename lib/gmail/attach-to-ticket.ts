import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { attachments, emails, tickets, type Ticket } from "@/db/schema";
import { incrementOpenClaimed } from "@/lib/agent-kpis";
import { recordCustomerContextEmail } from "@/lib/customer-context/record";
import {
	SHOPIFY_CONTACT_FROM,
	customerIdentityForEmail,
} from "@/lib/triage/contact-form";
import { markGmailMessageRead } from "./mark-read";
import { isSupportFromEmail, isSyntheticGmailThreadId } from "./send-reply";

/**
 * Finds the ticket that already owns this Gmail thread, if any.
 * Checks the ticket row first, then an already-promoted email in the thread.
 */
export async function findTicketForGmailThread(
	gmailThreadId: string,
	fallbackTicketId?: string | null,
): Promise<Ticket | null> {
	if (fallbackTicketId) {
		const [existing] = await db
			.select()
			.from(tickets)
			.where(eq(tickets.id, fallbackTicketId))
			.limit(1);
		if (existing) return existing;
	}

	if (!gmailThreadId || isSyntheticGmailThreadId(gmailThreadId)) {
		return null;
	}

	const [byThread] = await db
		.select()
		.from(tickets)
		.where(eq(tickets.gmailThreadId, gmailThreadId))
		.limit(1);
	if (byThread) return byThread;

	const [mate] = await db
		.select({ ticketId: emails.ticketId })
		.from(emails)
		.where(
			and(
				eq(emails.gmailThreadId, gmailThreadId),
				eq(emails.classificationStatus, "linked_to_ticket"),
			),
		)
		.limit(1);

	if (!mate?.ticketId) return null;

	const [fromMate] = await db
		.select()
		.from(tickets)
		.where(eq(tickets.id, mate.ticketId))
		.limit(1);
	return fromMate ?? null;
}

/**
 * If this inbound email belongs to an existing ticket thread, attach it
 * immediately so it shows in the conversation without waiting on triage.
 * Reopens closed/snoozed tickets when the customer writes back.
 */
export async function attachInboundEmailToExistingTicket(
	emailId: string,
): Promise<Ticket | null> {
	const [email] = await db
		.select()
		.from(emails)
		.where(eq(emails.id, emailId))
		.limit(1);
	if (!email) return null;

	const ticket = await findTicketForGmailThread(
		email.gmailThreadId,
		email.ticketId,
	);
	if (!ticket) return null;
	if (ticket.status === "spam" || ticket.status === "trash") {
		return ticket;
	}

	const now = new Date();
	await db
		.update(emails)
		.set({
			ticketId: ticket.id,
			classificationStatus: "linked_to_ticket",
			updatedAt: now,
		})
		.where(eq(emails.id, emailId));

	await db
		.update(attachments)
		.set({ ticketId: ticket.id })
		.where(eq(attachments.emailId, emailId));

	const shouldReopen =
		ticket.status === "closed" || ticket.status === "snoozed";
	await db
		.update(tickets)
		.set({
			status: shouldReopen ? "open" : ticket.status,
			resolvedAt: shouldReopen ? null : ticket.resolvedAt,
			updatedAt: now,
		})
		.where(eq(tickets.id, ticket.id));

	if (ticket.status === "closed" && ticket.assignedTo) {
		await incrementOpenClaimed(ticket.assignedTo);
	}

	await markGmailMessageRead(email.gmailMessageId, email.gmailThreadId);

	const identity = customerIdentityForEmail(email);
	const customerEmail =
		isSupportFromEmail(identity.email) || identity.email === SHOPIFY_CONTACT_FROM
			? ticket.customerEmail
			: identity.email;
	try {
		await recordCustomerContextEmail({
			emailId: email.id,
			customerEmail,
			emailType: ticket.category,
			typeKind: "category",
			followUp: true,
			receivedAt: email.receivedAt,
		});
	} catch (error) {
		console.error("[customer-context] failed to record attached email:", error);
	}

	return ticket;
}
