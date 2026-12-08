import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { findOrderIdsByNumber } from "@/lib/shopify/orders";
import { isTicketView, type QueueView } from "../_shared/queue-types";
import type { TicketViewFilter } from "../queue/ticket-view-filters";
import { ticketViewWhere } from "../queue/ticket-view-query";

/** Which ticket threads a queue view, saved view, or search should list. */
export type MailScopeInput = {
	queueView: QueueView;
	search: string;
	filter: TicketViewFilter | null;
	/** Status "All" lists every conversation, with no status restriction. */
	unscoped?: boolean;
	/** Limit the list to one inbox channel. */
	channel?: "gmail" | "contact-form" | "";
};

function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function containsPattern(raw: string): string {
	return `%${escapeLike(raw.trim().slice(0, 200))}%`;
}

/** Digits (optional leading #) that can be a Shopify order name. */
function shopifyOrderNumber(raw: string): string | null {
	const body = raw.trim().replace(/^#/, "").replace(/\s+/g, "");
	if (!/^\d{1,8}$/.test(body)) return null;
	return body;
}

async function shopifyOrderIds(raw: string): Promise<string[]> {
	const orderNumber = shopifyOrderNumber(raw);
	if (!orderNumber) return [];
	try {
		const ids = await findOrderIdsByNumber(orderNumber);
		return [...new Set(ids.filter((id) => id && id !== orderNumber))];
	} catch (err) {
		console.error("[mailThreadScope] Shopify order number lookup failed:", err);
		return [];
	}
}

function likeAny(columns: readonly string[], pattern: string): SQL {
	return sql.join(
		columns.map(
			(column) =>
				sql`coalesce(${sql.raw(column)}, '') ILIKE ${pattern} ESCAPE '\\'`,
		),
		sql` OR `,
	);
}

const TICKET_TEXT = [
	"cast(tickets.id as text)",
	"('puffin-' || left(cast(tickets.id as text), 5))",
	"tickets.customer_email",
	"tickets.customer_name",
	"tickets.shopify_customer_email",
	"tickets.message",
	"tickets.remarks",
	"tickets.ai_summary",
	"tickets.order_id",
	"tickets.category::text",
	"tickets.status::text",
	"tickets.priority::text",
] as const;

const EMAIL_TEXT = [
	"hit.subject",
	"hit.from_email",
	"hit.from_name",
	"hit.to_email",
	"hit.body_text",
	"hit.body_html",
] as const;

const REPLY_TEXT = [
	"replies.subject",
	"replies.from_email",
	"replies.to_email",
	"replies.body_text",
	"replies.body_html",
] as const;

/** A ticket row matches when the query appears in the ticket, its mail, or a reply. */
export async function ticketRecordMatchesText(raw: string): Promise<SQL> {
	const pattern = containsPattern(raw);
	const orderIds = await shopifyOrderIds(raw);
	const text = sql`(
		${likeAny(TICKET_TEXT, pattern)}
		OR ${tickets.gmailThreadId} IN (
			SELECT hit.gmail_thread_id FROM emails hit
			WHERE ${likeAny(EMAIL_TEXT, pattern)}
		)
		OR ${tickets.id} IN (
			SELECT hit.ticket_id FROM emails hit
			WHERE hit.ticket_id IS NOT NULL
				AND (${likeAny(EMAIL_TEXT, pattern)})
		)
		OR ${tickets.gmailThreadId} IN (
			SELECT replies.gmail_thread_id FROM replies
			WHERE replies.gmail_thread_id IS NOT NULL
				AND (${likeAny(REPLY_TEXT, pattern)})
		)
		OR ${tickets.id} IN (
			SELECT replies.ticket_id FROM replies
			WHERE replies.ticket_id IS NOT NULL
				AND (${likeAny(REPLY_TEXT, pattern)})
		)
		OR ${tickets.id} IN (
			SELECT a.ticket_id FROM attachments a
			WHERE a.ticket_id IS NOT NULL
				AND coalesce(a.original_filename, '') ILIKE ${pattern} ESCAPE '\\'
		)
		OR ${tickets.gmailThreadId} IN (
			SELECT hit.gmail_thread_id
			FROM attachments a
			JOIN emails hit ON hit.id = a.email_id
			WHERE coalesce(a.original_filename, '') ILIKE ${pattern} ESCAPE '\\'
		)
	)`;
	if (orderIds.length === 0) return text;
	return sql`(${text} OR ${inArray(tickets.orderId, orderIds)})`;
}

/**
 * Threads whose ticket, inbound mail, reply, or attachment name contains
 * the query. A numeric query also matches the Shopify order id behind that
 * order number. The fragment references the `e` emails alias.
 */
async function threadContainsText(raw: string): Promise<SQL> {
	const pattern = containsPattern(raw);
	const orderIds = await shopifyOrderIds(raw);
	const text = sql`(
		e.gmail_thread_id IN (
			SELECT hit.gmail_thread_id FROM emails hit
			WHERE ${likeAny(EMAIL_TEXT, pattern)}
		)
		OR e.gmail_thread_id IN (
			SELECT tickets.gmail_thread_id FROM tickets
			WHERE ${likeAny(TICKET_TEXT, pattern)}
		)
		OR e.gmail_thread_id IN (
			SELECT COALESCE(replies.gmail_thread_id, tickets.gmail_thread_id)
			FROM replies
			LEFT JOIN tickets ON tickets.id = replies.ticket_id
			WHERE ${likeAny(REPLY_TEXT, pattern)}
		)
		OR e.gmail_thread_id IN (
			SELECT hit.gmail_thread_id
			FROM attachments a
			JOIN emails hit ON hit.id = a.email_id
			WHERE coalesce(a.original_filename, '') ILIKE ${pattern} ESCAPE '\\'
		)
	)`;
	if (orderIds.length === 0) return text;
	return sql`(
		${text}
		OR e.gmail_thread_id IN (
			SELECT tickets.gmail_thread_id FROM tickets
			WHERE ${inArray(tickets.orderId, orderIds)}
		)
	)`;
}

function threadsFor(predicate: SQL): SQL {
	return sql`EXISTS (
		SELECT 1 FROM tickets
		WHERE tickets.gmail_thread_id = e.gmail_thread_id
			AND (${predicate})
	)`;
}

/**
 * Who an open thread belongs to, relative to the signed-in user.
 * `self` means they claimed an open ticket and should stay on it.
 */
export async function openThreadClaim(
	threadId: string | null | undefined,
): Promise<"self" | "other" | "none"> {
	const id = threadId?.trim();
	if (!id) return "none";
	const [row] = await db
		.select({ assignedTo: tickets.assignedTo, status: tickets.status })
		.from(tickets)
		.where(eq(tickets.gmailThreadId, id))
		.limit(1);
	if (!row?.assignedTo) return "none";
	if (row.status !== "open") return "other";
	const userId = (await auth())?.user?.id;
	return row.assignedTo === userId ? "self" : "other";
}

/**
 * Open holds mail that has not been filed, plus open tickets with no assignee.
 * An assigned ticket leaves Open and is listed under that agent in Team,
 * except the open ticket the current user just claimed, which stays on screen.
 * Snoozed, closed, spam, and trash live only in those sections.
 * An email can be filed into a section without opening a ticket.
 */
export function threadsInOpenSection(
	gmailThreadId: SQL,
	keepThreadId?: string | null,
): SQL {
	const keep = keepThreadId?.trim() ?? "";
	const leavesOpen = keep
		? sql`(
				tickets.status <> 'open'
				OR (
					tickets.assigned_to IS NOT NULL
					AND tickets.gmail_thread_id <> ${keep}
				)
			)`
		: sql`(
				tickets.status <> 'open'
				OR tickets.assigned_to IS NOT NULL
			)`;
	return sql`NOT EXISTS (
		SELECT 1 FROM tickets
		WHERE tickets.gmail_thread_id = ${gmailThreadId}
			AND ${leavesOpen}
	)
	AND NOT EXISTS (
		SELECT 1 FROM emails filed
		WHERE filed.gmail_thread_id = ${gmailThreadId}
			AND filed.queue_status IS NOT NULL
			AND filed.queue_status <> 'open'
			AND NOT EXISTS (
				SELECT 1 FROM tickets
				WHERE tickets.gmail_thread_id = ${gmailThreadId}
			)
	)
	AND NOT (
		NOT EXISTS (
			SELECT 1 FROM tickets
			WHERE tickets.gmail_thread_id = ${gmailThreadId}
		)
		AND EXISTS (
			SELECT 1 FROM emails flow
			WHERE flow.gmail_thread_id = ${gmailThreadId}
				AND flow.subject ~* 'action needed:[[:space:]]*potential damaged order for'
		)
	)`;
}

/**
 * SQL restriction for the mail list. Each status section lists threads whose
 * ticket has that status. Open also includes threads that are not tickets yet.
 * `keepThreadId` keeps a ticket the viewer assigned to themselves in Open.
 * Search matches any text in the thread's ticket, emails, or replies.
 * The fragment references the `e` emails alias.
 */
const CONTACT_FORM_FROM = "mailer@shopify.com";

/** Threads that belong to one inbox, referencing the `e` emails alias. */
function channelScope(channel: MailScopeInput["channel"]): SQL | null {
	if (channel === "contact-form") {
		return sql`EXISTS (
			SELECT 1 FROM emails hit
			WHERE hit.gmail_thread_id = e.gmail_thread_id
				AND lower(hit.from_email) = ${CONTACT_FORM_FROM}
		)`;
	}
	if (channel === "gmail") {
		return sql`EXISTS (
			SELECT 1 FROM emails hit
			WHERE hit.gmail_thread_id = e.gmail_thread_id
				AND lower(hit.from_email) <> ${CONTACT_FORM_FROM}
		)`;
	}
	return null;
}

function withChannel(scope: SQL | null, channel: MailScopeInput["channel"]): SQL | null {
	const extra = channelScope(channel);
	if (!extra) return scope;
	if (!scope) return extra;
	return sql`(${scope}) AND (${extra})`;
}

export async function mailThreadScope(
	input: MailScopeInput | null | undefined,
	options?: { keepThreadId?: string | null },
): Promise<SQL | null> {
	const search = input?.search?.trim() ?? "";
	const view = input?.queueView ?? "open";
	const filter = input?.filter ?? null;
	const channel = input?.channel;
	if (search) return withChannel(await threadContainsText(search), channel);

	if (input?.unscoped) return withChannel(null, channel);

	if (filter) {
		const userId =
			filter.assigned_to === "me" ? ((await auth())?.user?.id ?? null) : null;
		return withChannel(threadsFor(ticketViewWhere(filter, userId)), channel);
	}

	if (view === "open") {
		return withChannel(
			threadsInOpenSection(sql`e.gmail_thread_id`, options?.keepThreadId),
			channel,
		);
	}

	if (view === "mine") {
		const userId = (await auth())?.user?.id;
		if (!userId) return withChannel(sql`false`, channel);
		return withChannel(
			threadsFor(
				and(
					eq(tickets.assignedTo, userId),
					inArray(tickets.status, ["open", "snoozed"]),
				) ?? sql`false`,
			),
			channel,
		);
	}

	if (view === "order-updates") {
		return withChannel(sql`false`, channel);
	}

	if (!isTicketView(view)) return withChannel(sql`false`, channel);
	return withChannel(
		sql`(
		EXISTS (
			SELECT 1 FROM tickets
			WHERE tickets.gmail_thread_id = e.gmail_thread_id
				AND tickets.status = ${view}
		)
		OR (
			NOT EXISTS (
				SELECT 1 FROM tickets
				WHERE tickets.gmail_thread_id = e.gmail_thread_id
			)
			AND EXISTS (
				SELECT 1 FROM emails filed
				WHERE filed.gmail_thread_id = e.gmail_thread_id
					AND filed.queue_status = ${view}
			)
		)
	)`,
		channel,
	);
}
