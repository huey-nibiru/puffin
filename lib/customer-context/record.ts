import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
	customerContextEmails,
	customerContexts,
	emails,
	tickets,
} from "@/db/schema";
import { isSupportFromEmail } from "@/lib/gmail/send-reply";
import {
	SHOPIFY_CONTACT_FROM,
	customerIdentityForEmail,
} from "@/lib/triage/contact-form";
import { isDamagedOrderAlertEmail } from "@/lib/triage/damaged-order-alert";
import { normalizeContextType } from "./labels";

const pendingPortraits = new Set<string>();

export function takePendingPortraitCustomers(): string[] {
	const customers = [...pendingPortraits];
	pendingPortraits.clear();
	return customers;
}

function normalizeCustomerEmail(email: string | null | undefined): string {
	return email?.trim().toLowerCase() ?? "";
}

function isSkippableAddress(email: string): boolean {
	return (
		!email || isSupportFromEmail(email) || email === SHOPIFY_CONTACT_FROM
	);
}

/**
 * Folds one inbound message into the customer's email counts.
 * The same email id is ignored on a second call. Returns the customer
 * address when a new row was stored.
 */
export async function recordCustomerContextEmail(
	input: {
		emailId: string;
		customerEmail: string;
		emailType: string | null;
		typeKind: "category" | "ignore";
		followUp: boolean;
		receivedAt: Date;
	},
	options?: { enqueue?: boolean },
): Promise<string | null> {
	const customerEmail = normalizeCustomerEmail(input.customerEmail);
	if (isSkippableAddress(customerEmail)) return null;

	const inserted = await db
		.insert(customerContextEmails)
		.values({
			emailId: input.emailId,
			customerEmail,
			emailType: normalizeContextType(input.emailType, input.typeKind),
			followUp: input.followUp,
			receivedAt: input.receivedAt,
		})
		.onConflictDoNothing({ target: customerContextEmails.emailId })
		.returning({ emailId: customerContextEmails.emailId });

	if (inserted.length === 0) return null;

	await recomputeCustomerContext(customerEmail);
	if (options?.enqueue !== false) pendingPortraits.add(customerEmail);
	return customerEmail;
}

async function recomputeCustomerContext(customerEmail: string): Promise<void> {
	const rows = await db
		.select({
			emailType: customerContextEmails.emailType,
			receivedAt: customerContextEmails.receivedAt,
		})
		.from(customerContextEmails)
		.where(eq(customerContextEmails.customerEmail, customerEmail));

	const countsByType: Record<string, number> = {};
	let firstEmailAt: Date | null = null;
	let lastEmailAt: Date | null = null;
	for (const row of rows) {
		countsByType[row.emailType] = (countsByType[row.emailType] ?? 0) + 1;
		if (!firstEmailAt || row.receivedAt < firstEmailAt) firstEmailAt = row.receivedAt;
		if (!lastEmailAt || row.receivedAt > lastEmailAt) lastEmailAt = row.receivedAt;
	}

	const now = new Date();
	await db
		.insert(customerContexts)
		.values({
			email: customerEmail,
			emailCount: rows.length,
			countsByType,
			firstEmailAt,
			lastEmailAt,
			stale: true,
			updatedAt: now,
		})
		.onConflictDoUpdate({
			target: customerContexts.email,
			set: {
				emailCount: rows.length,
				countsByType,
				firstEmailAt,
				lastEmailAt,
				stale: true,
				updatedAt: now,
			},
		});
}

/**
 * Inserts classified mail that never went through recordCustomerContextEmail.
 * Contact-form notifications are attributed to the customer on the form.
 * Portraits for this backlog stay on the stale queue instead of jumping ahead
 * of mail recorded in the current triage run.
 */
export async function backfillMissingCustomerContextEmails(): Promise<number> {
	const inserted = await db.execute<{ customer_email: string }>(sql`
		INSERT INTO customer_context_emails (
			email_id,
			customer_email,
			email_type,
			follow_up,
			received_at
		)
		SELECT
			e.id,
			lower(trim(e.from_email)),
			CASE
				WHEN e.classification_status = 'ignored'
					THEN COALESCE(e.ignore_reason::text, 'other')
				ELSE COALESCE(t.category::text, 'other')
			END,
			CASE
				WHEN e.ticket_id IS NULL THEN false
				WHEN EXISTS (
					SELECT 1
					FROM emails earlier
					WHERE earlier.ticket_id = e.ticket_id
						AND earlier.id <> e.id
						AND (
							earlier.received_at < e.received_at
							OR (
								earlier.received_at = e.received_at
								AND earlier.id::text < e.id::text
							)
						)
				) THEN true
				ELSE false
			END,
			e.received_at
		FROM emails e
		LEFT JOIN tickets t ON t.id = e.ticket_id
		WHERE e.classification_status IN ('ignored', 'linked_to_ticket', 'needs_review')
			AND lower(trim(e.from_email)) <> 'hello@drinknooly.com'
			AND lower(trim(e.from_email)) <> ${SHOPIFY_CONTACT_FROM}
			AND COALESCE(e.subject, '') !~* 'action needed:[[:space:]]*potential damaged order'
			AND NOT EXISTS (
				SELECT 1
				FROM customer_context_emails existing
				WHERE existing.email_id = e.id
			)
		ON CONFLICT (email_id) DO NOTHING
		RETURNING customer_email
	`);

	const customers = new Set(
		inserted.rows.map((row) => row.customer_email).filter(Boolean),
	);

	const contactForms = await db
		.select({
			id: emails.id,
			fromEmail: emails.fromEmail,
			fromName: emails.fromName,
			bodyText: emails.bodyText,
			bodyHtml: emails.bodyHtml,
			subject: emails.subject,
			receivedAt: emails.receivedAt,
			classificationStatus: emails.classificationStatus,
			ignoreReason: emails.ignoreReason,
			ticketId: emails.ticketId,
			category: tickets.category,
			followUp: sql<boolean>`CASE
				WHEN ${emails.ticketId} IS NULL THEN false
				WHEN EXISTS (
					SELECT 1
					FROM emails earlier
					WHERE earlier.ticket_id = ${emails.ticketId}
						AND earlier.id <> ${emails.id}
						AND (
							earlier.received_at < ${emails.receivedAt}
							OR (
								earlier.received_at = ${emails.receivedAt}
								AND earlier.id::text < ${emails.id}::text
							)
						)
				) THEN true
				ELSE false
			END`,
		})
		.from(emails)
		.leftJoin(tickets, eq(tickets.id, emails.ticketId))
		.where(
			and(
				sql`lower(trim(${emails.fromEmail})) = ${SHOPIFY_CONTACT_FROM}`,
				inArray(emails.classificationStatus, [
					"ignored",
					"linked_to_ticket",
					"needs_review",
				]),
				sql`COALESCE(${emails.subject}, '') !~* 'action needed:[[:space:]]*potential damaged order'`,
				sql`NOT EXISTS (
					SELECT 1
					FROM customer_context_emails existing
					WHERE existing.email_id = ${emails.id}
				)`,
			),
		);

	for (const row of contactForms) {
		if (isDamagedOrderAlertEmail(row)) continue;
		const identity = customerIdentityForEmail(row);
		if (isSkippableAddress(identity.email)) continue;
		const ignored = row.classificationStatus === "ignored";
		const recorded = await recordCustomerContextEmail(
			{
				emailId: row.id,
				customerEmail: identity.email,
				emailType: ignored ? row.ignoreReason : row.category,
				typeKind: ignored ? "ignore" : "category",
				followUp: !ignored && Boolean(row.followUp),
				receivedAt: row.receivedAt,
			},
			{ enqueue: false },
		);
		if (recorded) customers.add(recorded);
	}

	await syncCustomerContextCounts();
	if (customers.size > 0) {
		console.log(
			`[customer-context] backfilled mail for ${customers.size} customers`,
		);
	}
	return customers.size;
}

/** Rebuilds counts from the email ledger. Leaves an existing portrait in place when the counts did not change. */
async function syncCustomerContextCounts(): Promise<void> {
	await db.execute(sql`
		INSERT INTO customer_contexts (
			email,
			email_count,
			counts_by_type,
			first_email_at,
			last_email_at,
			stale,
			updated_at
		)
		SELECT
			customer_email,
			sum(type_count)::int,
			jsonb_object_agg(email_type, type_count),
			min(first_at),
			max(last_at),
			true,
			now()
		FROM (
			SELECT
				customer_email,
				email_type,
				count(*)::int AS type_count,
				min(received_at) AS first_at,
				max(received_at) AS last_at
			FROM customer_context_emails
			GROUP BY customer_email, email_type
		) typed
		GROUP BY customer_email
		ON CONFLICT (email) DO UPDATE SET
			email_count = EXCLUDED.email_count,
			counts_by_type = EXCLUDED.counts_by_type,
			first_email_at = EXCLUDED.first_email_at,
			last_email_at = EXCLUDED.last_email_at,
			stale = CASE
				WHEN customer_contexts.email_count IS DISTINCT FROM EXCLUDED.email_count
					OR customer_contexts.counts_by_type IS DISTINCT FROM EXCLUDED.counts_by_type
				THEN true
				ELSE customer_contexts.stale
			END,
			updated_at = CASE
				WHEN customer_contexts.email_count IS DISTINCT FROM EXCLUDED.email_count
					OR customer_contexts.counts_by_type IS DISTINCT FROM EXCLUDED.counts_by_type
				THEN now()
				ELSE customer_contexts.updated_at
			END
	`);
}
