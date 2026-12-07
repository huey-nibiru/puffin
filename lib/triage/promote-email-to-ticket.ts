import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
	emails,
	tickets,
	attachments,
	auditLog,
	replies,
	type Ticket,
} from "@/db/schema";
import { markGmailMessageRead } from "@/lib/gmail/mark-read";
import {
	customerIdentityForEmail,
	isNotifierDisplayName,
	SHOPIFY_CONTACT_FROM,
} from "./contact-form";
import { emailBodyForTriage } from "./email-body";

interface PromoteOptions {
	category?: string | null;
	priority?: "low" | "normal" | "high" | "urgent";
	aiSummary?: string | null;
	aiCategoryConfidence?: number | null;
	/** Override customer when the From address is a store/Flow notifier. */
	customerEmail?: string | null;
	customerName?: string | null;
	orderId?: string | null;
	orderMatchConfidence?: number | null;
	message?: string | null;
	/** Link to an existing ticket (e.g. prior damaged-order alert for same order). */
	existingTicketId?: string | null;
	source?: string;
	detectedLanguage?: string | null;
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

		const identity = customerIdentityForEmail(email);
		const customer = {
			email: options.customerEmail?.trim().toLowerCase() || identity.email,
			name:
				options.customerName !== undefined
					? options.customerName?.trim() || null
					: identity.name,
		};
		const orderId =
			options.orderId !== undefined
				? options.orderId
				: email.candidateOrderId;
		const orderMatchConfidence =
			options.orderMatchConfidence !== undefined
				? options.orderMatchConfidence?.toFixed(3) ?? null
				: email.orderMatchConfidence;
		const message =
			options.message !== undefined
				? options.message
				: emailBodyForTriage(email.bodyText, email.bodyHtml) || null;

		if (email.ticketId) {
			const [existing] = await tx
				.select()
				.from(tickets)
				.where(eq(tickets.id, email.ticketId))
				.limit(1);
			if (existing) {
				const ticket = await applyContactFormCustomer(tx, existing, customer);
				if (email.classificationStatus !== "linked_to_ticket") {
					await tx
						.update(emails)
						.set({
							classificationStatus: "linked_to_ticket",
							updatedAt: new Date(),
						})
						.where(eq(emails.id, emailId));
				}
				return {
					ticket,
					gmailMessageId: email.gmailMessageId,
					gmailThreadId: email.gmailThreadId,
				};
			}
		}

		if (options.existingTicketId) {
			const [existingTicket] = await tx
				.select()
				.from(tickets)
				.where(eq(tickets.id, options.existingTicketId))
				.limit(1);
			if (existingTicket) {
				const ticket = await applyContactFormCustomer(tx, existingTicket, customer);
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
			ticket = await applyContactFormCustomer(tx, ticketByThread, customer);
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
			ticket = await applyContactFormCustomer(tx, existingTicket, customer);
		} else {
			[ticket] = await tx
				.insert(tickets)
				.values({
					gmailThreadId: email.gmailThreadId,
					customerEmail: customer.email,
					customerName: customer.name,
					message,
					category: (options.category ?? null) as Ticket["category"],
					priority: options.priority ?? "normal",
					orderId,
					orderMatchConfidence,
					aiSummary: options.aiSummary ?? null,
					aiCategoryConfidence: options.aiCategoryConfidence?.toFixed(3),
					detectedLanguage: options.detectedLanguage ?? null,
					openedAt: email.receivedAt,
				})
				.returning();

			await tx.insert(auditLog).values({
				entityType: "ticket",
				entityId: ticket.id,
				event: "ticket.created",
				actorType: "system",
				metadata: {
					source: options.source ?? "email_triage",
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

	// Apply automation rules after ticket creation
	const { applyAutomationRules } = await import("@/lib/automation-rules");
	const { autoAssignTicket } = await import("@/lib/auto-assign");

	// Run automation rules (async, don't block promotion)
	applyAutomationRules(
		promoted.ticket.id,
		"ticket_created",
		undefined,
	).catch((error) => {
		console.error("[Automation] Failed to apply rules:", error);
	});

	// Auto-assign if no assignment exists
	if (!promoted.ticket.assignedTo) {
		autoAssignTicket(promoted.ticket.id).catch((error) => {
			console.error("[Auto-assign] Failed:", error);
		});
	}

	return promoted.ticket;
}

/**
 * Contact-form tickets created before we read the form Email field still
 * point at Shopify's mailer. Point those at the customer when this message
 * is the notification itself.
 */
async function applyContactFormCustomer(
	tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
	ticket: Ticket,
	customer: { email: string; name: string | null },
): Promise<Ticket> {
	if (ticket.customerEmail.trim().toLowerCase() !== SHOPIFY_CONTACT_FROM) {
		return ticket;
	}
	if (customer.email === SHOPIFY_CONTACT_FROM) return ticket;

	const now = new Date();
	const [updated] = await tx
		.update(tickets)
		.set({
			customerEmail: customer.email,
			customerName: isNotifierDisplayName(ticket.customerName)
				? customer.name
				: ticket.customerName,
			updatedAt: now,
		})
		.where(eq(tickets.id, ticket.id))
		.returning();

	await tx
		.update(replies)
		.set({ toEmail: customer.email, updatedAt: now })
		.where(
			and(
				eq(replies.ticketId, ticket.id),
				eq(replies.status, "draft"),
				sql`lower(${replies.toEmail}) = ${SHOPIFY_CONTACT_FROM}`,
			),
		);

	return updated ?? ticket;
}
