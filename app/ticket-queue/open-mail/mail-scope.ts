import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { findOrderIdsByNumber } from "@/lib/shopify/orders";
import { isTicketView, type QueueView } from "../_shared/queue-types";
import {
	openViewIncludesUnfiledMail,
	type TicketViewFilter,
} from "../queue/ticket-view-filters";
import { ticketViewWhere } from "../queue/ticket-view-query";

/** Which ticket threads a queue view, saved view, or search should list. */
export type MailScopeInput = {
	queueView: QueueView;
	search: string;
	filter: TicketViewFilter | null;
	/** Status "All" lists every conversation, with no status restriction. */
	unscoped?: boolean;
	/** Limit the list to one inbox channel. */
	channel?: "gmail" | "";
	/** One sidebar inbox. Its address decides which threads belong here. */
	inboxId?: string;
	/** Limit the list to tickets with this label. */
	labelId?: string;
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

function unfiledOpenMail(keepThreadId?: string | null): SQL {
	return sql`(
		NOT EXISTS (
			SELECT 1 FROM tickets
			WHERE tickets.gmail_thread_id = e.gmail_thread_id
		)
		AND (${threadsInOpenSection(sql`e.gmail_thread_id`, keepThreadId)})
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
 * ticket has that status. Open and Unassigned also include conversations that
 * are not tickets yet, so a reload picks up newly ingested mail.
 * `keepThreadId` keeps a ticket the viewer assigned to themselves in Open.
 * Search matches any text in the thread's ticket, emails, or replies.
 * The fragment references the `e` emails alias.
 */
/** Threads that belong to one mailbox, referencing the `e` emails alias. */
async function mailboxScope(
	input: MailScopeInput | null | undefined,
): Promise<SQL | null> {
	const inboxId = input?.inboxId?.trim() ?? "";
	if (inboxId) {
		const address = await addressForInbox(inboxId);
		if (!address) return sql`false`;
		return sql`EXISTS (
			SELECT 1 FROM emails hit
			WHERE hit.gmail_thread_id = e.gmail_thread_id
				AND (
					lower(hit.to_email) = ${address}
					OR lower(hit.from_email) = ${address}
				)
		)`;
	}
	if (input?.channel === "gmail") {
		return sql`EXISTS (
			SELECT 1 FROM emails hit
			WHERE hit.gmail_thread_id = e.gmail_thread_id
		)`;
	}
	return null;
}

function withMailbox(scope: SQL | null, mailbox: SQL | null): SQL | null {
	if (!mailbox) return scope;
	if (!scope) return mailbox;
	return sql`(${scope}) AND (${mailbox})`;
}

function labelScope(labelId: string | null | undefined): SQL | null {
	const id = labelId?.trim() ?? "";
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
		return null;
	}
	return sql`EXISTS (
		SELECT 1 FROM tickets
		JOIN ticket_labels ON ticket_labels.ticket_id = tickets.id
		WHERE tickets.gmail_thread_id = e.gmail_thread_id
			AND ticket_labels.label_id = ${id}::uuid
	)`;
}

async function addressForInbox(inboxId: string): Promise<string | null> {
	const { unscopedQuery } = await import("@/db");
	const { workspaceIdForQuery } = await import("@/lib/workspace");
	const workspaceId = await workspaceIdForQuery();
	if (!workspaceId) return null;
	if (inboxId === "gmail") {
		const [row] = await unscopedQuery<{ gmail_mailbox: string | null }>(
			`SELECT gmail_mailbox FROM workspaces
			 WHERE id = $1 AND gmail_connected = true`,
			[workspaceId],
		);
		return row?.gmail_mailbox?.trim().toLowerCase() || null;
	}
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(inboxId)) {
		return null;
	}
	const [row] = await unscopedQuery<{ email_address: string | null }>(
		`SELECT email_address FROM inboxes WHERE id = $1 AND account_id = $2`,
		[inboxId, workspaceId],
	);
	return row?.email_address?.trim().toLowerCase() || null;
}

/** Address shown for the selected sidebar inbox. */
export async function inboxMailboxLabel(inboxId: string): Promise<string | null> {
	return addressForInbox(inboxId);
}

export async function mailThreadScope(
	input: MailScopeInput | null | undefined,
	options?: { keepThreadId?: string | null },
): Promise<SQL | null> {
	const search = input?.search?.trim() ?? "";
	const view = input?.queueView ?? "open";
	const filter = input?.filter ?? null;
	const mailbox = await mailboxScope(input);
	const label = labelScope(input?.labelId);
	const finish = (scope: SQL | null) => withMailbox(withMailbox(scope, mailbox), label);
	if (search) return finish(await threadContainsText(search));

	if (input?.unscoped) return finish(null);

	if (filter) {
		const userId =
			filter.assigned_to === "me" ? ((await auth())?.user?.id ?? null) : null;
		const ticketsInView = threadsFor(ticketViewWhere(filter, userId));
		if (openViewIncludesUnfiledMail(filter)) {
			return finish(sql`(
				(${ticketsInView})
				OR ${unfiledOpenMail(options?.keepThreadId)}
			)`);
		}
		return finish(ticketsInView);
	}

	if (view === "open") {
		return finish(threadsInOpenSection(sql`e.gmail_thread_id`, options?.keepThreadId));
	}

	if (view === "mine") {
		const userId = (await auth())?.user?.id;
		if (!userId) return finish(sql`false`);
		return finish(
			threadsFor(
				and(
					eq(tickets.assignedTo, userId),
					inArray(tickets.status, ["open", "snoozed"]),
				) ?? sql`false`,
			),
		);
	}

	if (view === "order-updates") {
		return finish(sql`false`);
	}

	if (!isTicketView(view)) return finish(sql`false`);
	return finish(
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
	);
}
