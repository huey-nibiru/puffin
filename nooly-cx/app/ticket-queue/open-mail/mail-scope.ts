import {
	and,
	eq,
	ilike,
	inArray,
	or,
	sql,
	type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { findOrderIdsByNumber } from "@/lib/shopify/orders";
import { isTicketView, type QueueView } from "../_shared/queue-types";
import type { TicketViewFilter } from "../queue/ticket-view-filters";
import { ticketViewWhere } from "../queue/ticket-view-query";

const TICKET_UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COMPLETE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type TicketSearch =
	| { kind: "email"; email: string; exact: boolean }
	| {
			kind: "lookup";
			ticketExact: string | null;
			ticketPrefix: string | null;
			orderNumber: string | null;
	  };

/** Which ticket threads a queue view, saved view, or search should list. */
export type MailScopeInput = {
	queueView: QueueView;
	search: string;
	filter: TicketViewFilter | null;
};

function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Same rules as ticket search: id, email, or Shopify order number. */
function parseTicketSearch(raw: string): TicketSearch | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;
	const lower = trimmed.toLowerCase();

	if (lower.includes("@")) {
		if (lower.replace(/@/g, "").length < 2) return null;
		return {
			kind: "email",
			email: lower,
			exact: COMPLETE_EMAIL_RE.test(lower),
		};
	}

	const withoutLabel = lower.replace(/^nooly-cx-/, "");
	const ticketExact = TICKET_UUID_RE.test(withoutLabel) ? withoutLabel : null;
	const ticketPrefix =
		!ticketExact && /^[0-9a-f]{4,8}$/.test(withoutLabel) ? withoutLabel : null;
	const orderBody = withoutLabel.replace(/^#/, "").replace(/\s+/g, "");
	const orderNumber = /^\d+$/.test(orderBody) ? orderBody : null;

	if (!ticketExact && !ticketPrefix && !orderNumber) return null;
	return { kind: "lookup", ticketExact, ticketPrefix, orderNumber };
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

async function searchPredicate(parsed: TicketSearch): Promise<SQL> {
	if (parsed.kind === "email") {
		const pattern = `%${escapeLike(parsed.email)}%`;
		return (
			(parsed.exact
				? or(
						sql`lower(${tickets.customerEmail}) = ${parsed.email}`,
						sql`lower(${tickets.shopifyCustomerEmail}) = ${parsed.email}`,
					)
				: or(
						ilike(tickets.customerEmail, pattern),
						ilike(tickets.shopifyCustomerEmail, pattern),
					)) ?? sql`false`
		);
	}

	let shopifyOrderIds: string[] = [];
	if (parsed.orderNumber && parsed.orderNumber.length <= 8) {
		try {
			shopifyOrderIds = await findOrderIdsByNumber(parsed.orderNumber);
		} catch (err) {
			console.error("[mailThreadScope] Shopify order number lookup failed:", err);
		}
	}

	const conditions: SQL[] = [];
	if (parsed.ticketExact) {
		conditions.push(eq(tickets.id, parsed.ticketExact));
	}
	if (parsed.ticketPrefix) {
		conditions.push(
			sql`cast(${tickets.id} as text) ilike ${`${parsed.ticketPrefix}%`}`,
		);
	}
	if (parsed.orderNumber) {
		const ids = [...new Set([parsed.orderNumber, ...shopifyOrderIds])];
		conditions.push(inArray(tickets.orderId, ids));
	}
	return conditions.length === 0 ? sql`false` : (or(...conditions) ?? sql`false`);
}

/**
 * SQL restriction for the mail list. Each status section lists threads whose
 * ticket has that status. Open also includes threads that are not tickets yet.
 * `keepThreadId` keeps a ticket the viewer assigned to themselves in Open.
 * The fragment references the `e` emails alias.
 */
export async function mailThreadScope(
	input: MailScopeInput | null | undefined,
	options?: { keepThreadId?: string | null },
): Promise<SQL | null> {
	const search = input?.search?.trim() ?? "";
	const view = input?.queueView ?? "open";
	const filter = input?.filter ?? null;
	if (search) {
		const parsed = parseTicketSearch(search);
		if (!parsed) return sql`false`;
		return threadsFor(await searchPredicate(parsed));
	}

	if (filter) {
		const userId =
			filter.assigned_to === "me"
				? ((await auth())?.user?.id ?? null)
				: null;
		return threadsFor(ticketViewWhere(filter, userId));
	}

	if (view === "open") {
		return threadsInOpenSection(
			sql`e.gmail_thread_id`,
			options?.keepThreadId,
		);
	}

	if (view === "mine") {
		const userId = (await auth())?.user?.id;
		if (!userId) return sql`false`;
		return threadsFor(
			and(
				eq(tickets.assignedTo, userId),
				inArray(tickets.status, ["open", "snoozed"]),
			) ?? sql`false`,
		);
	}

	if (view === "order-updates") {
		return sql`false`;
	}

	if (!isTicketView(view)) return sql`false`;
	return sql`(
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
	)`;
}
