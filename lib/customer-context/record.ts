import { AsyncLocalStorage } from "node:async_hooks";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
	customerContextEmails,
	customerContexts,
	emails,
} from "@/db/schema";
import {
	parseShopifyContactForm,
	SHOPIFY_CONTACT_FROM,
} from "@/lib/triage/contact-form";
import {
	contextCustomerEmail,
	isContextSkippedEmail,
	supportMailboxAddresses,
} from "./identity";
import { normalizeContextEmailType } from "./compare";

type ContextRun = { recorded: string[] };

const runs = new AsyncLocalStorage<ContextRun>();

/** Triage calls this so portraits can prefer people recorded in this process. */
export function runWithCustomerContextRecording<T>(
	fn: () => Promise<T>,
): Promise<T> {
	return runs.run({ recorded: [] }, fn);
}

export function customersRecordedThisRun(): string[] {
	return [...(runs.getStore()?.recorded ?? [])];
}

function noteRecordedCustomer(email: string) {
	const run = runs.getStore();
	if (!run || run.recorded.includes(email)) return;
	run.recorded.push(email);
}

export type RecordContextInput = {
	emailId: string;
	fromEmail: string;
	fromName?: string | null;
	bodyText?: string | null;
	bodyHtml?: string | null;
	subject?: string | null;
	receivedAt: Date;
	emailType: string | null;
	followUp: boolean;
	ticketCustomerEmail?: string | null;
};

/**
 * Records one classified inbound email. Idempotent on email id.
 * A failure is logged and swallowed so triage and attachment still succeed.
 */
export async function recordCustomerContextEmail(
	input: RecordContextInput,
): Promise<void> {
	try {
		const recorded = await writeContextEmail(input);
		if (recorded) noteRecordedCustomer(recorded);
	} catch (error) {
		console.error("Customer context write failed:", error);
	}
}

/**
 * After a ticket is opened from a thread, count the other messages as
 * follow-ups. The originating email is recorded with follow-up false when
 * it was not already written.
 */
export async function recordRemainingTicketEmails(input: {
	ticketId: string;
	originEmailId: string;
	customerEmail: string;
	category: string | null;
}): Promise<void> {
	try {
		const rows = await db
			.select({
				id: emails.id,
				fromEmail: emails.fromEmail,
				fromName: emails.fromName,
				bodyText: emails.bodyText,
				bodyHtml: emails.bodyHtml,
				subject: emails.subject,
				receivedAt: emails.receivedAt,
			})
			.from(emails)
			.where(eq(emails.ticketId, input.ticketId));

		for (const row of rows) {
			await recordCustomerContextEmail({
				emailId: row.id,
				fromEmail: row.fromEmail,
				fromName: row.fromName,
				bodyText: row.bodyText,
				bodyHtml: row.bodyHtml,
				subject: row.subject,
				receivedAt: row.receivedAt,
				emailType: input.category,
				followUp: row.id !== input.originEmailId,
				ticketCustomerEmail: input.customerEmail,
			});
		}
	} catch (error) {
		console.error("Customer context write failed:", error);
	}
}

async function writeContextEmail(input: RecordContextInput): Promise<string | null> {
	const customerEmail = contextCustomerEmail(input);
	if (!customerEmail) return null;

	const emailType = normalizeContextEmailType(input.emailType);
	const receivedAt = input.receivedAt;

	return db.transaction(async (tx) => {
		const inserted = await tx
			.insert(customerContextEmails)
			.values({
				emailId: input.emailId,
				customerEmail,
				emailType,
				followUp: input.followUp,
				receivedAt,
			})
			.onConflictDoNothing()
			.returning({ emailId: customerContextEmails.emailId });

		if (inserted.length === 0) return null;
		await recomputeCustomer(tx, customerEmail);
		return customerEmail;
	});
}

async function recomputeCustomer(
	tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
	customerEmail: string,
) {
	const grouped = await tx
		.select({
			emailType: customerContextEmails.emailType,
			count: sql<number>`cast(count(*) as int)`,
			firstAt: sql<Date>`min(${customerContextEmails.receivedAt})`,
			lastAt: sql<Date>`max(${customerContextEmails.receivedAt})`,
		})
		.from(customerContextEmails)
		.where(eq(customerContextEmails.customerEmail, customerEmail))
		.groupBy(customerContextEmails.emailType);

	const counts: Record<string, number> = {};
	let total = 0;
	let firstEmailAt: Date | null = null;
	let lastEmailAt: Date | null = null;
	for (const row of grouped) {
		const count = Number(row.count);
		if (!Number.isFinite(count) || count <= 0) continue;
		counts[row.emailType] = count;
		total += count;
		const firstAt = new Date(row.firstAt);
		const lastAt = new Date(row.lastAt);
		if (!firstEmailAt || firstAt < firstEmailAt) firstEmailAt = firstAt;
		if (!lastEmailAt || lastAt > lastEmailAt) lastEmailAt = lastAt;
	}

	const now = new Date();
	await tx
		.insert(customerContexts)
		.values({
			email: customerEmail,
			emailCount: total,
			countsByType: counts,
			firstEmailAt,
			lastEmailAt,
			stale: true,
			updatedAt: now,
		})
		.onConflictDoUpdate({
			target: customerContexts.email,
			set: {
				emailCount: total,
				countsByType: counts,
				firstEmailAt,
				lastEmailAt,
				stale: true,
				updatedAt: now,
			},
		});
}

type QueryRows = { rows?: unknown[] };

function rowsOf<T>(result: unknown): T[] {
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as QueryRows).rows ?? []) as T[];
	}
	return [];
}

function textArray(values: string[]) {
	const unique = [
		...new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean)),
	];
	if (unique.length === 0) return sql`ARRAY[]::text[]`;
	return sql`ARRAY[${sql.join(
		unique.map((value) => sql`${value}`),
		sql`, `,
	)}]::text[]`;
}

const DAMAGED_SUBJECT =
	"action needed:[[:space:]]*potential damaged order for[[:space:]]*#?[[:digit:]]+";

/**
 * One set-based insert of already-classified mail, contact-form rows parsed
 * in TypeScript, then one aggregation. New backfill rows use updated_at =
 * now() so they sit behind older stale portraits. Existing rows keep
 * updated_at, and stale flips only when the counts actually change.
 */
export async function backfillCustomerContexts(): Promise<void> {
	const mailboxes = supportMailboxAddresses();
	await db.execute(sql`
		with resolved as (
			select
				e.id as email_id,
				e.received_at,
				e.classification_status,
				lower(e.from_email) as from_email,
				e.ticket_id,
				case
					when lower(e.from_email) = any(${textArray(mailboxes)}) then nullif(lower(t.customer_email), '')
					else lower(e.from_email)
				end as customer_email,
				case
					when e.classification_status = 'ignored' then coalesce(e.ignore_reason::text, 'other')
					when t.category is not null then t.category::text
					when e.ignore_reason is not null then e.ignore_reason::text
					else 'other'
				end as email_type
			from emails e
			left join tickets t on t.id = e.ticket_id
			where e.classification_status in ('ignored', 'linked_to_ticket', 'needs_review')
				and lower(e.from_email) <> ${SHOPIFY_CONTACT_FROM}
				and coalesce(e.subject, '') !~* ${DAMAGED_SUBJECT}
				and not exists (
					select 1 from customer_context_emails c where c.email_id = e.id
				)
		)
		insert into customer_context_emails (
			email_id, customer_email, email_type, follow_up, received_at
		)
		select
			r.email_id,
			r.customer_email,
			r.email_type,
			case
				when r.ticket_id is null then false
				when r.classification_status = 'ignored' then false
				when r.from_email = any(${textArray(mailboxes)}) then true
				when exists (
					select 1 from emails earlier
					where earlier.ticket_id = r.ticket_id
						and earlier.id <> r.email_id
						and earlier.received_at < r.received_at
						and earlier.classification_status in ('ignored', 'linked_to_ticket', 'needs_review')
						and coalesce(earlier.subject, '') !~* ${DAMAGED_SUBJECT}
						and lower(earlier.from_email) <> all(${textArray(mailboxes)})
				) then true
				else false
			end,
			r.received_at
		from resolved r
		where r.customer_email is not null
			and r.customer_email <> ${SHOPIFY_CONTACT_FROM}
			and r.customer_email <> all(${textArray(mailboxes)})
		on conflict (email_id) do nothing
	`);

	try {
		await insertContactFormLedger(mailboxes);
	} catch (error) {
		console.error("Customer context contact-form backfill failed:", error);
	}

	await db.execute(sql`
		insert into customer_contexts (
			email,
			email_count,
			counts_by_type,
			habits,
			stale,
			first_email_at,
			last_email_at,
			updated_at
		)
		select
			customer_email,
			sum(cnt)::int,
			jsonb_object_agg(email_type, cnt),
			'[]'::jsonb,
			true,
			min(first_at),
			max(last_at),
			now()
		from (
			select
				customer_email,
				email_type,
				count(*)::int as cnt,
				min(received_at) as first_at,
				max(received_at) as last_at
			from customer_context_emails
			group by customer_email, email_type
		) counts
		group by customer_email
		on conflict (email) do update set
			email_count = excluded.email_count,
			counts_by_type = excluded.counts_by_type,
			first_email_at = excluded.first_email_at,
			last_email_at = excluded.last_email_at,
			stale = true
		where customer_contexts.email_count is distinct from excluded.email_count
			or customer_contexts.counts_by_type is distinct from excluded.counts_by_type
	`);
}

type ContactFormRow = {
	id: string;
	from_email: string;
	from_name: string | null;
	body_text: string | null;
	body_html: string | null;
	subject: string | null;
	received_at: Date | string;
	classification_status: string;
	ignore_reason: string | null;
	ticket_id: string | null;
	ticket_category: string | null;
	has_earlier: boolean;
};

async function insertContactFormLedger(mailboxes: string[]): Promise<void> {
	const result = await db.execute(sql`
		select
			e.id,
			e.from_email,
			e.from_name,
			e.body_text,
			e.body_html,
			e.subject,
			e.received_at,
			e.classification_status,
			e.ignore_reason::text as ignore_reason,
			e.ticket_id,
			t.category::text as ticket_category,
			exists (
				select 1 from emails earlier
				where earlier.ticket_id = e.ticket_id
					and earlier.id <> e.id
					and earlier.received_at < e.received_at
					and earlier.classification_status in ('ignored', 'linked_to_ticket', 'needs_review')
					and coalesce(earlier.subject, '') !~* ${DAMAGED_SUBJECT}
					and lower(earlier.from_email) <> all(${textArray(mailboxes)})
			) as has_earlier
		from emails e
		left join tickets t on t.id = e.ticket_id
		where e.classification_status in ('ignored', 'linked_to_ticket', 'needs_review')
			and lower(e.from_email) = ${SHOPIFY_CONTACT_FROM}
			and coalesce(e.subject, '') !~* ${DAMAGED_SUBJECT}
			and not exists (
				select 1 from customer_context_emails c where c.email_id = e.id
			)
	`);

	const values: {
		emailId: string;
		customerEmail: string;
		emailType: string;
		followUp: boolean;
		receivedAt: Date;
	}[] = [];

	for (const row of rowsOf<ContactFormRow>(result)) {
		const form = parseShopifyContactForm(row.body_text, row.body_html);
		const customer = form?.email ?? null;
		if (!customer || isContextSkippedEmail(customer)) continue;
		const receivedAt = new Date(row.received_at);
		if (Number.isNaN(receivedAt.getTime())) continue;
		const emailType =
			row.classification_status === "ignored"
				? normalizeContextEmailType(row.ignore_reason)
				: normalizeContextEmailType(row.ticket_category ?? row.ignore_reason);
		const followUp =
			row.classification_status !== "ignored" &&
			Boolean(row.ticket_id) &&
			Boolean(row.has_earlier);
		values.push({
			emailId: row.id,
			customerEmail: customer,
			emailType,
			followUp,
			receivedAt,
		});
	}

	if (values.length === 0) return;
	await db.insert(customerContextEmails).values(values).onConflictDoNothing();
}
