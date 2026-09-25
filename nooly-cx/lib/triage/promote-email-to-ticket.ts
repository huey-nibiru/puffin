import { eq, and } from "drizzle-orm";
import { db } from "@/db";
import {
	emails,
	tickets,
	attachments,
	auditLog,
	type Ticket,
} from "@/db/schema";
import { markGmailMessageRead } from "@/lib/gmail/mark-read";
import { emailBodyForTriage } from "./email-body";

interface PromoteOptions {
	category?: string | null;
	priority?: "low" | "normal" | "high" | "urgent";
	aiSummary?: string | null;
	aiCategoryConfidence?: number | null;
}

/**
 * Promotes a classified email into a ticket.
 *
 * Handles two cases:
 *   1. Thread continuation — another email in the same gmail_thread_id has
 *      already been promoted. We link this email to that existing ticket
 *      instead of creating a duplicate.
 *   2. New issue — no ticket exists for this thread yet, so create one.
 *
 * Idempotent: if this email is already linked to a ticket, returns it
 * as-is rather than creating a second one.
 */
export async function promoteEmailToTicket(
	emailId: string,
	options: PromoteOptions = {},
): Promise<Ticket> {
	const promoted = await db.transaction(async (tx) => {
		const [email] = await tx
			.select()
			.from(emails)
			.where(eq(emails.id, emailId))
			.limit(1)
			.for("update");

		if (!email) throw new Error(`Email ${emailId} not found`);

		if (email.ticketId) {
			const [existing] = await tx
				.select()
				.from(tickets)
				.where(eq(tickets.id, email.ticketId))
				.limit(1);
			if (existing) {
				return {
					ticket: existing,
					gmailMessageId: email.gmailMessageId,
					gmailThreadId: email.gmailThreadId,
				};
			}
		}

		// Thread continuation: a ticket already owns this Gmail thread (or
		// another email in it was promoted). Attach here instead of opening
		// a second ticket for the same conversation.
		const [ticketByThread] = await tx
			.select()
			.from(tickets)
			.where(eq(tickets.gmailThreadId, email.gmailThreadId))
			.limit(1);

		const [threadMate] = ticketByThread
			? [null]
			: await tx
					.select({ ticketId: emails.ticketId })
					.from(emails)
					.where(
						and(
							eq(emails.gmailThreadId, email.gmailThreadId),
							eq(emails.classificationStatus, "linked_to_ticket"),
						),
					)
					.limit(1);

		let ticket: Ticket;

		if (ticketByThread) {
			ticket = ticketByThread;
		} else if (threadMate?.ticketId) {
			const [existingTicket] = await tx
				.select()
				.from(tickets)
				.where(eq(tickets.id, threadMate.ticketId))
				.limit(1);

			if (!existingTicket) {
				throw new Error(
					`Dangling ticket reference ${threadMate.ticketId} for thread ${email.gmailThreadId}`,
				);
			}
			ticket = existingTicket;
		} else {
			[ticket] = await tx
				.insert(tickets)
				.values({
					gmailThreadId: email.gmailThreadId,
					customerEmail: email.fromEmail,
					customerName: email.fromName,
					message: emailBodyForTriage(email.bodyText, email.bodyHtml) || null,
					category: (options.category ?? null) as Ticket["category"],
					priority: options.priority ?? "normal",
					orderId: email.candidateOrderId,
					orderMatchConfidence: email.orderMatchConfidence,
					aiSummary: options.aiSummary ?? null,
					aiCategoryConfidence: options.aiCategoryConfidence?.toFixed(3),
					openedAt: email.receivedAt,
				})
				.returning();

			await tx.insert(auditLog).values({
				entityType: "ticket",
				entityId: ticket.id,
				event: "ticket.created",
				actorType: "system",
				metadata: {
					source: "email_triage",
					originatingEmailId: email.id,
				},
			});
		}

		await tx
			.update(emails)
			.set({
				ticketId: ticket.id,
				classificationStatus: "linked_to_ticket",
				updatedAt: new Date(),
			})
			.where(eq(emails.id, emailId));

		await tx
			.update(attachments)
			.set({ ticketId: ticket.id })
			.where(eq(attachments.emailId, emailId));

		return {
			ticket,
			gmailMessageId: email.gmailMessageId,
			gmailThreadId: email.gmailThreadId,
		};
	});

	await markGmailMessageRead(promoted.gmailMessageId, promoted.gmailThreadId);
	return promoted.ticket;
}
