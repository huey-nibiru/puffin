import { and, desc, eq, or, sql, type SQL } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { emails, replies, tickets } from "@/db/schema";
import { getLatestMessage } from "@/app/ticket-queue/_shared/format";
import {
	customerIdentityForEmail,
	isShopifyContactMailer,
} from "@/lib/triage/contact-form";
import { htmlToPlainText } from "@/lib/triage/email-body";
import { syncGmailThread } from "@/lib/gmail/sync-thread";
import { isSupportFromEmail, SUPPORT_FROM_EMAIL } from "@/lib/gmail/send-reply";
import { getObjectUrl } from "@/lib/s3/client";
import { createTtlCache } from "@/lib/ttl-cache";
import { findCustomerByEmail } from "@/lib/shopify/customers";
import { findOrdersByEmail, type ShopifyOrder } from "@/lib/shopify/orders";
import { orderDisplayTotal } from "@/lib/shopify/order-display-total";
import { shopifyAdminOrderUrl } from "@/app/ticket-queue/_shared/shopify-order";
import { formatCurrency, formatShopifyStatus } from "@/app/ticket-queue/_shared/format";
import { splitEmailBodies } from "./sanitize-html";
import type {
	ClassificationStatus,
	CustomerPanel,
	EmailThread,
	InboxCounts,
	InboxPage,
	InboxParams,
	MailSortField,
	MailTicketFilter,
	ThreadListItem,
	ThreadMessage,
} from "./types";

/**
 * Read-only inbox queries.
 *
 * There is no separate read-only database role or replica URL in this app
 * (only DATABASE_URL). Each read runs inside a transaction with
 * `transaction_read_only` so a mistake in this module cannot write.
 *
 * Search is ILIKE across subject, from, to, and body_text. Postgres full-text
 * search is available, but emails has no tsvector column or GIN index, so a
 * leading-wildcard ILIKE cannot use the existing btree indexes. Suggested
 * indexes, not applied:
 *
 *   CREATE INDEX emails_received_at_idx ON emails (received_at DESC);
 *   CREATE INDEX emails_thread_received_idx
 *     ON emails (gmail_thread_id, received_at DESC);
 *   CREATE INDEX emails_from_email_lower_idx ON emails (lower(from_email));
 *   CREATE INDEX emails_search_idx ON emails USING gin (
 *     (
 *       setweight(to_tsvector('english', coalesce(subject, '')), 'A') ||
 *       setweight(to_tsvector('simple', coalesce(from_email, '')), 'A') ||
 *       setweight(to_tsvector('simple', coalesce(to_email, '')), 'B') ||
 *       setweight(to_tsvector('english', coalesce(body_text, '')), 'C')
 *     )
 *   );
 *
 * gmail_thread_id and from_email already have btree indexes.
 * cc, in_reply_to, and references are not stored, so threads group by
 * gmail_thread_id (always present). There is no read/unread column.
 */

const PAGE_SIZE = 30;
const THREAD_MESSAGE_CAP = 200;

const countsCache = createTtlCache<InboxCounts>(30_000, 2);

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function requireAgent() {
	const session = await auth();
	if (
		!session?.hasAccess ||
		(session.role !== "admin" && session.role !== "agent")
	) {
		throw new Error("Unauthorized");
	}
	return session;
}

async function readOnly<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
	return db.transaction(async (tx) => {
		await tx.execute(sql`SET LOCAL transaction_read_only = on`);
		return run(tx);
	});
}

function asRows(result: unknown): Record<string, unknown>[] {
	if (Array.isArray(result)) return result as Record<string, unknown>[];
	if (result && typeof result === "object" && "rows" in result) {
		const rows = (result as { rows: unknown }).rows;
		if (Array.isArray(rows)) return rows as Record<string, unknown>[];
	}
	return [];
}

function asInt(value: unknown): number {
	const parsed = typeof value === "number" ? value : Number(value);
	return Number.isFinite(parsed) ? parsed : 0;
}

function asDate(value: unknown): Date {
	if (value instanceof Date) return value;
	return new Date(String(value ?? ""));
}

function asString(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	return trimmed || null;
}

function likePattern(value: string): string {
	return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function utcStart(day: string): Date {
	return new Date(`${day}T00:00:00.000Z`);
}

function utcNextDay(day: string): Date {
	const date = utcStart(day);
	date.setUTCDate(date.getUTCDate() + 1);
	return date;
}

function startOfUtcToday(): Date {
	const now = new Date();
	return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function looksLikeMarkup(value: string): boolean {
	const sample = value.slice(0, 280);
	return /<\/?[a-z!]|@[a-z-]+|\{\s*[a-z-]+\s*:/i.test(sample);
}

function snippetFrom(bodyText: string, bodyHtml: string): string {
	const raw = bodyText.trim();
	const fromText = raw && !looksLikeMarkup(raw) ? getLatestMessage(raw) : "";
	const fromHtml = htmlToPlainText(bodyHtml);
	const stripped = raw ? htmlToPlainText(raw.replace(/<[^>]*>/g, " ")) : "";
	const plain =
		[fromText, fromHtml, stripped].find(
			(value) => value.replace(/\s/g, "").length > 12 && !looksLikeMarkup(value),
		) ?? "";
	const line = plain
		.replace(/\/\*[\s\S]*?\*\//g, " ")
		.replace(/\s+/g, " ")
		.trim();
	if (!line || looksLikeMarkup(line)) return "";
	return line.length > 140 ? `${line.slice(0, 139)}…` : line;
}

function listWhere(params: InboxParams, scope: SQL | null) {
	const conditions: SQL[] = [sql`TRUE`];
	if (scope) conditions.push(scope);
	if (params.q) {
		const pattern = likePattern(params.q);
		conditions.push(sql`(
			coalesce(e.subject, '') ILIKE ${pattern} ESCAPE '\\'
			OR e.from_email ILIKE ${pattern} ESCAPE '\\'
			OR coalesce(e.from_name, '') ILIKE ${pattern} ESCAPE '\\'
			OR coalesce(e.to_email, '') ILIKE ${pattern} ESCAPE '\\'
			OR coalesce(e.body_text, '') ILIKE ${pattern} ESCAPE '\\'
			OR coalesce(e.body_html, '') ILIKE ${pattern} ESCAPE '\\'
		)`);
	}
	if (params.from) {
		const pattern = likePattern(params.from);
		conditions.push(sql`(
			e.from_email ILIKE ${pattern} ESCAPE '\\'
			OR coalesce(e.from_name, '') ILIKE ${pattern} ESCAPE '\\'
		)`);
	}
	if (params.status) {
		conditions.push(sql`e.classification_status::text = ${params.status}`);
	}
	if (params.fromDate) {
		conditions.push(sql`e.received_at >= ${utcStart(params.fromDate)}`);
	}
	if (params.toDate) {
		conditions.push(sql`e.received_at < ${utcNextDay(params.toDate)}`);
	}
	if (params.view === "tickets") {
		conditions.push(sql`EXISTS (
			SELECT 1 FROM emails detected
			WHERE detected.gmail_thread_id = e.gmail_thread_id
				AND detected.ticket_id IS NOT NULL
		)`);
	} else if (params.view === "attachments") {
		conditions.push(sql`EXISTS (
			SELECT 1 FROM attachments a WHERE a.email_id = e.id
		)`);
	} else if (params.view === "today") {
		conditions.push(sql`e.received_at >= ${startOfUtcToday()}`);
	} else 	if (params.view === "week") {
		conditions.push(sql`e.received_at >= ${new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)}`);
	}
	appendTicketFilter(conditions, params.ticketFilter);
	return sql.join(conditions, sql` AND `);
}

function appendTicketFilter(conditions: SQL[], filter: MailTicketFilter | undefined) {
	if (!filter) return;
	const ticket: SQL[] = [];
	if (filter.priority !== "any") {
		ticket.push(sql`t.priority::text = ${filter.priority}`);
	}
	if (filter.status !== "any") {
		ticket.push(sql`t.status::text = ${filter.status}`);
	}
	if (filter.category !== "any") {
		ticket.push(sql`t.category::text = ${filter.category}`);
	}
	if (filter.order === "yes") {
		ticket.push(sql`nullif(t.order_id, '') IS NOT NULL`);
	}
	const unmatchedOnly = filter.order === "no" && ticket.length === 0;
	if (filter.order === "no" && !unmatchedOnly) {
		ticket.push(sql`nullif(t.order_id, '') IS NULL`);
	}
	if (ticket.length > 0) {
		conditions.push(sql`EXISTS (
			SELECT 1 FROM tickets t
			WHERE t.gmail_thread_id = e.gmail_thread_id
				AND ${sql.join(ticket, sql` AND `)}
		)`);
	} else if (unmatchedOnly) {
		conditions.push(sql`NOT EXISTS (
			SELECT 1 FROM tickets t
			WHERE t.gmail_thread_id = e.gmail_thread_id
				AND nullif(t.order_id, '') IS NOT NULL
		)`);
	}
	if (filter.classification !== "any") {
		conditions.push(sql`EXISTS (
			SELECT 1 FROM emails classified
			WHERE classified.gmail_thread_id = e.gmail_thread_id
				AND classified.classification_status::text = ${filter.classification}
		)`);
	}
	if (filter.ignoreReason !== "any") {
		conditions.push(sql`EXISTS (
			SELECT 1 FROM emails ignored
			WHERE ignored.gmail_thread_id = e.gmail_thread_id
				AND ignored.ignore_reason::text = ${filter.ignoreReason}
		)`);
	}
	if (filter.attachments === "yes") {
		conditions.push(sql`EXISTS (
			SELECT 1 FROM emails attached
			JOIN attachments a ON a.email_id = attached.id
			WHERE attached.gmail_thread_id = e.gmail_thread_id
		)`);
	} else if (filter.attachments === "no") {
		conditions.push(sql`NOT EXISTS (
			SELECT 1 FROM emails attached
			JOIN attachments a ON a.email_id = attached.id
			WHERE attached.gmail_thread_id = e.gmail_thread_id
		)`);
	}
}

/** Sort expression over the `latest` inbox alias. Nulls sort last. */
function threadSortKey(field: MailSortField): SQL {
	const support = SUPPORT_FROM_EMAIL.toLowerCase();
	switch (field) {
		case "activity":
			return sql`GREATEST(
				latest.received_at,
				COALESCE((
					SELECT max(r.sent_at) FROM replies r
					WHERE r.gmail_thread_id = latest.gmail_thread_id AND r.status = 'sent'
				), latest.received_at),
				COALESCE((
					SELECT max(t.updated_at) FROM tickets t
					WHERE t.gmail_thread_id = latest.gmail_thread_id
				), latest.received_at)
			)`;
		case "created":
			return sql`COALESCE(
				(SELECT min(t.created_at) FROM tickets t WHERE t.gmail_thread_id = latest.gmail_thread_id),
				(SELECT min(e2.received_at) FROM emails e2 WHERE e2.gmail_thread_id = latest.gmail_thread_id)
			)`;
		case "priority":
			return sql`(
				SELECT CASE t.priority::text
					WHEN 'urgent' THEN 4
					WHEN 'high' THEN 3
					WHEN 'normal' THEN 2
					WHEN 'low' THEN 1
					ELSE NULL
				END
				FROM tickets t
				WHERE t.gmail_thread_id = latest.gmail_thread_id
				ORDER BY t.updated_at DESC
				LIMIT 1
			)`;
		case "pending":
			return sql`(
				SELECT CASE
					WHEN customer_at IS NOT NULL
						AND (support_at IS NULL OR customer_at > support_at)
					THEN customer_at
					ELSE NULL
				END
				FROM (
					SELECT
						(
							SELECT max(e2.received_at)
							FROM emails e2
							WHERE e2.gmail_thread_id = latest.gmail_thread_id
								AND lower(e2.from_email) <> ${support}
						) AS customer_at,
						(
							SELECT max(ts) FROM (
								SELECT max(e2.received_at) AS ts
								FROM emails e2
								WHERE e2.gmail_thread_id = latest.gmail_thread_id
									AND lower(e2.from_email) = ${support}
								UNION ALL
								SELECT max(r.sent_at)
								FROM replies r
								WHERE r.gmail_thread_id = latest.gmail_thread_id
									AND r.status = 'sent'
							) times
						) AS support_at
				) pending
			)`;
		case "message":
			return sql`GREATEST(
				latest.received_at,
				COALESCE((
					SELECT max(r.sent_at) FROM replies r
					WHERE r.gmail_thread_id = latest.gmail_thread_id AND r.status = 'sent'
				), latest.received_at)
			)`;
	}
}

function countsFrom(row: Record<string, unknown>): InboxCounts {
	return {
		all: asInt(row.all),
		tickets: asInt(row.tickets),
		today: asInt(row.today),
		week: asInt(row.week),
		attachments: asInt(row.attachments),
	};
}

async function loadCounts(tx: Tx, scope: SQL | null): Promise<InboxCounts> {
	const today = startOfUtcToday();
	const week = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
	if (!scope) {
		return countsCache.get("inbox-counts-v2", async () => {
			const result = await tx.execute(sql`
				SELECT
					count(DISTINCT gmail_thread_id)::int AS "all",
					count(DISTINCT gmail_thread_id) FILTER (
						WHERE received_at >= ${today}
					)::int AS "today",
					count(DISTINCT gmail_thread_id) FILTER (
						WHERE received_at >= ${week}
					)::int AS "week",
					count(DISTINCT gmail_thread_id) FILTER (
						WHERE EXISTS (
							SELECT 1 FROM emails detected
							WHERE detected.gmail_thread_id = emails.gmail_thread_id
								AND detected.ticket_id IS NOT NULL
						)
					)::int AS "tickets",
					count(DISTINCT gmail_thread_id) FILTER (
						WHERE EXISTS (
							SELECT 1 FROM attachments a WHERE a.email_id = emails.id
						)
					)::int AS "attachments"
				FROM emails
			`);
			return countsFrom(asRows(result)[0] ?? {});
		});
	}

	const result = await tx.execute(sql`
		SELECT
			count(DISTINCT e.gmail_thread_id)::int AS "all",
			count(DISTINCT e.gmail_thread_id) FILTER (
				WHERE e.received_at >= ${today}
			)::int AS "today",
			count(DISTINCT e.gmail_thread_id) FILTER (
				WHERE e.received_at >= ${week}
			)::int AS "week",
			count(DISTINCT e.gmail_thread_id) FILTER (
				WHERE EXISTS (
					SELECT 1 FROM emails detected
					WHERE detected.gmail_thread_id = e.gmail_thread_id
						AND detected.ticket_id IS NOT NULL
				)
			)::int AS "tickets",
			count(DISTINCT e.gmail_thread_id) FILTER (
				WHERE EXISTS (
					SELECT 1 FROM attachments a WHERE a.email_id = e.id
				)
			)::int AS "attachments"
		FROM emails e
		WHERE ${scope}
	`);
	return countsFrom(asRows(result)[0] ?? {});
}

function isClassification(value: string): value is ClassificationStatus {
	return (
		value === "unclassified" ||
		value === "processing" ||
		value === "ignored" ||
		value === "needs_review" ||
		value === "linked_to_ticket"
	);
}

export async function loadInbox(
	params: InboxParams,
	scope: SQL | null = null,
): Promise<InboxPage> {
	await requireAgent();
	const where = listWhere(params, scope);
	const direction = params.sort === "oldest" ? sql`ASC` : sql`DESC`;
	const sortKey = params.sortBy ? threadSortKey(params.sortBy) : sql`latest.received_at`;
	const offset = (params.page - 1) * PAGE_SIZE;

	return readOnly(async (tx) => {
		const counts = await loadCounts(tx, scope);
		const listResult = await tx.execute(sql`
				WITH matched AS (
					SELECT
						e.id,
						e.gmail_thread_id,
						e.from_email,
						e.from_name,
						e.subject,
						e.classification_status,
						e.received_at,
						left(coalesce(e.body_text, ''), 500) AS body_text,
						left(coalesce(e.body_html, ''), 2000) AS body_html
					FROM emails e
					WHERE ${where}
				),
				latest AS (
					SELECT DISTINCT ON (gmail_thread_id)
						id,
						gmail_thread_id,
						from_email,
						from_name,
						subject,
						classification_status,
						received_at,
						body_text,
						body_html
					FROM matched
					ORDER BY gmail_thread_id, received_at DESC
				)
				SELECT
					latest.id,
					latest.gmail_thread_id AS "threadId",
					latest.from_email AS "fromEmail",
					latest.from_name AS "fromName",
					latest.subject,
					latest.classification_status AS "classificationStatus",
					latest.received_at AS "receivedAt",
					latest.body_text AS "bodyText",
					latest.body_html AS "bodyHtml",
					(
						SELECT count(*)::int
						FROM emails e2
						WHERE e2.gmail_thread_id = latest.gmail_thread_id
					) AS "messageCount",
					EXISTS (
						SELECT 1
						FROM emails e2
						JOIN attachments a ON a.email_id = e2.id
						WHERE e2.gmail_thread_id = latest.gmail_thread_id
					) AS "hasAttachments",
					(
						SELECT e2.ticket_id
						FROM emails e2
						WHERE e2.gmail_thread_id = latest.gmail_thread_id
							AND e2.ticket_id IS NOT NULL
						ORDER BY e2.received_at DESC
						LIMIT 1
					) AS "ticketId"
				FROM latest
				ORDER BY ${sortKey} ${direction} NULLS LAST, latest.gmail_thread_id ${direction}
				LIMIT ${PAGE_SIZE}
				OFFSET ${offset}
			`);
		const totalResult = await tx.execute(sql`
			SELECT count(DISTINCT e.gmail_thread_id)::int AS total
			FROM emails e
			WHERE ${where}
		`);

		const threads: ThreadListItem[] = asRows(listResult).map((row) => {
			const status = asString(row.classificationStatus) ?? "unclassified";
			return {
				id: String(row.id),
				threadId: String(row.threadId),
				fromName: asString(row.fromName),
				fromEmail: String(row.fromEmail ?? ""),
				subject: asString(row.subject) ?? "(no subject)",
				snippet: snippetFrom(String(row.bodyText ?? ""), String(row.bodyHtml ?? "")),
				receivedAt: asDate(row.receivedAt).toISOString(),
				hasAttachments: row.hasAttachments === true,
				messageCount: asInt(row.messageCount),
				classificationStatus: isClassification(status) ? status : "unclassified",
				ticketId: asString(row.ticketId),
			};
		});

		return {
			counts,
			threads,
			total: asInt(asRows(totalResult)[0]?.total),
			page: params.page,
			pageSize: PAGE_SIZE,
		};
	});
}

/**
 * Reply / customer-panel identity for a thread. Shopify contact-form
 * notifications arrive from mailer@shopify.com — use the form Email field.
 */
function customerFromInbound(
	inbound: {
		fromEmail: string;
		fromName: string | null;
		bodyText: string | null;
		bodyHtml: string | null;
	}[],
	outbound: { toEmail: string | null }[],
): { email: string | null; name: string | null } {
	// inbound is newest-first from the query.
	for (const email of inbound) {
		if (isSupportFromEmail(email.fromEmail)) continue;
		const customer = customerIdentityForEmail(email);
		if (isShopifyContactMailer(customer.email)) continue;
		return customer;
	}
	for (const reply of outbound) {
		if (
			reply.toEmail &&
			!isSupportFromEmail(reply.toEmail) &&
			!isShopifyContactMailer(reply.toEmail)
		) {
			return { email: reply.toEmail, name: null };
		}
	}
	return { email: null, name: null };
}

async function signAttachments(
	files: {
		id: string;
		originalFilename: string | null;
		contentType: string;
		fileSizeBytes: number | null;
		s3Bucket: string;
		s3Key: string;
	}[],
): Promise<ThreadMessage["attachments"]> {
	return Promise.all(
		files.map(async (file) => {
			const url = await getObjectUrl(file.s3Bucket, file.s3Key).catch((err) => {
				console.error("[email] failed to sign attachment URL:", err);
				return null;
			});
			return {
				id: file.id,
				filename: file.originalFilename?.trim() || file.s3Key.split("/").pop() || "attachment",
				contentType: file.contentType,
				sizeBytes: file.fileSizeBytes,
				url,
			};
		}),
	);
}

type StoredMailbox = { email: string; name: string | null };

function mailboxList(
	stored: StoredMailbox[] | null | undefined,
	fallback?: string | null,
): StoredMailbox[] {
	if (stored) return stored;
	const email = fallback?.trim().toLowerCase();
	return email ? [{ email, name: null }] : [];
}

export async function loadThread(threadId: string): Promise<EmailThread | null> {
	await requireAgent();
	if (!threadId) return null;

	// Pull new mail and fill To/Cc/Bcc on messages ingested before those
	// headers were stored. A failure still shows the thread we already have.
	await syncGmailThread(threadId).catch((error) => {
		console.error("[email] thread sync failed:", error);
	});

	const loaded = await readOnly(async (tx) => {
		const inbound = await tx.query.emails.findMany({
			where: eq(emails.gmailThreadId, threadId),
			orderBy: [desc(emails.receivedAt)],
			limit: THREAD_MESSAGE_CAP,
			columns: {
				id: true,
				fromEmail: true,
				fromName: true,
				toEmail: true,
				toRecipients: true,
				ccRecipients: true,
				bccRecipients: true,
				subject: true,
				bodyText: true,
				bodyHtml: true,
				receivedAt: true,
				ticketId: true,
				classificationStatus: true,
				queueStatus: true,
				gmailMessageId: true,
			},
			with: {
				attachments: {
					columns: {
						id: true,
						originalFilename: true,
						contentType: true,
						fileSizeBytes: true,
						s3Bucket: true,
						s3Key: true,
					},
				},
			},
		});
		const outbound = await tx
			.select({
				id: replies.id,
				fromEmail: replies.fromEmail,
				toEmail: replies.toEmail,
				toRecipients: replies.toRecipients,
				ccRecipients: replies.ccRecipients,
				bccRecipients: replies.bccRecipients,
				subject: replies.subject,
				bodyText: replies.bodyText,
				bodyHtml: replies.bodyHtml,
				sentAt: replies.sentAt,
				createdAt: replies.createdAt,
				gmailMessageId: replies.gmailMessageId,
				ticketId: replies.ticketId,
			})
			.from(replies)
			.leftJoin(tickets, eq(replies.ticketId, tickets.id))
			.where(
				and(
					eq(replies.status, "sent"),
					or(
						eq(replies.gmailThreadId, threadId),
						eq(tickets.gmailThreadId, threadId),
					),
				),
			)
			.orderBy(desc(replies.sentAt))
			.limit(THREAD_MESSAGE_CAP);
		return { inbound, outbound };
	});

	if (loaded.inbound.length === 0 && loaded.outbound.length === 0) return null;

	const replyGmailIds = new Set(
		loaded.outbound
			.map((reply) => reply.gmailMessageId)
			.filter((id): id is string => Boolean(id)),
	);

	const inboundMessages: ThreadMessage[] = await Promise.all(
		loaded.inbound
			.filter((email) => !email.gmailMessageId || !replyGmailIds.has(email.gmailMessageId))
			.map(async (email) => {
				const bodies = splitEmailBodies(email.bodyText, email.bodyHtml);
				return {
					id: email.id,
					direction: "inbound" as const,
					fromSupport: isSupportFromEmail(email.fromEmail),
					fromName: email.fromName,
					fromEmail: email.fromEmail,
					to: mailboxList(email.toRecipients, email.toEmail),
					cc: mailboxList(email.ccRecipients),
					bcc: mailboxList(email.bccRecipients),
					subject: email.subject,
					sentAt: email.receivedAt.toISOString(),
					text: bodies.text,
					quotedText: bodies.quotedText,
					html: bodies.html,
					quotedHtml: bodies.quotedHtml,
					hasRemoteImages: bodies.hasRemoteImages,
					attachments: await signAttachments(email.attachments),
				};
			}),
	);

	const outboundMessages: ThreadMessage[] = loaded.outbound.map((reply) => {
		const bodies = splitEmailBodies(reply.bodyText, reply.bodyHtml);
		return {
			id: reply.id,
			direction: "outbound" as const,
			fromSupport: isSupportFromEmail(reply.fromEmail),
			fromName: null,
			fromEmail: reply.fromEmail,
			to: mailboxList(reply.toRecipients, reply.toEmail),
			cc: mailboxList(reply.ccRecipients),
			bcc: mailboxList(reply.bccRecipients),
			subject: reply.subject,
			sentAt: (reply.sentAt ?? reply.createdAt).toISOString(),
			text: bodies.text,
			quotedText: bodies.quotedText,
			html: bodies.html,
			quotedHtml: bodies.quotedHtml,
			hasRemoteImages: bodies.hasRemoteImages,
			attachments: [],
		};
	});

	const messages = [...inboundMessages, ...outboundMessages].sort((a, b) =>
		a.sentAt < b.sentAt ? -1 : a.sentAt > b.sentAt ? 1 : 0,
	);
	const customer = customerFromInbound(loaded.inbound, loaded.outbound);
	const ticketId =
		loaded.inbound.find((email) => email.ticketId)?.ticketId ??
		loaded.outbound.find((reply) => reply.ticketId)?.ticketId ??
		null;
	const subject =
		messages.find((message) => message.subject?.trim())?.subject?.trim() ||
		"(no subject)";

	const latestStatus = loaded.inbound[0]?.classificationStatus ?? null;
	const queueStatus =
		loaded.inbound.find((email) => email.queueStatus)?.queueStatus ?? null;

	return {
		threadId,
		subject,
		ticketId,
		classificationStatus: isClassification(latestStatus ?? "")
			? latestStatus
			: latestStatus
				? "unclassified"
				: null,
		customerEmail: customer.email,
		customerName: customer.name,
		truncated:
			loaded.inbound.length >= THREAD_MESSAGE_CAP ||
			loaded.outbound.length >= THREAD_MESSAGE_CAP,
		messages,
		queueStatus:
			queueStatus === "open" ||
			queueStatus === "closed" ||
			queueStatus === "snoozed" ||
			queueStatus === "spam" ||
			queueStatus === "trash"
				? queueStatus
				: null,
	};
}

export async function loadCustomerPanel(
	email: string,
	fallbackName: string | null,
): Promise<CustomerPanel | null> {
	await requireAgent();
	const trimmed = email.trim().toLowerCase();
	if (!trimmed) return null;

	const [customerResult, ordersResult] = await Promise.allSettled([
		findCustomerByEmail(trimmed),
		findOrdersByEmail(trimmed, { first: 50, detail: "history" }),
	]);

	const customer = customerResult.status === "fulfilled" ? customerResult.value : null;
	const orders = ordersResult.status === "fulfilled" ? ordersResult.value : [];
	const failed = customerResult.status === "rejected" || ordersResult.status === "rejected";
	if (failed) {
		console.error(
			"[email] customer lookup failed:",
			customerResult.status === "rejected" ? customerResult.reason : null,
			ordersResult.status === "rejected" ? ordersResult.reason : null,
		);
	}

	const name =
		customer?.displayName ||
		[customer?.firstName, customer?.lastName].filter(Boolean).join(" ") ||
		fallbackName;

	return {
		email: trimmed,
		name: name?.trim() || null,
		phone: customer?.phone ?? null,
		storeHref: `/customers?q=${encodeURIComponent(trimmed)}`,
		orders: orders.map(toOrderLink),
		error: failed ? "Some store details could not be loaded." : null,
	};
}

function toOrderLink(order: ShopifyOrder) {
	const total = orderDisplayTotal(order.currentTotal, order.total);
	return {
		id: order.shopifyOrderId,
		name: order.orderName,
		createdAt: order.shopifyCreatedAt.toISOString(),
		totalLabel:
			total == null ? null : formatCurrency(total, order.currencyCode || "USD"),
		fulfillment: formatShopifyStatus(
			order.displayFulfillmentStatus ?? order.fulfillmentStatus,
		),
		href: shopifyAdminOrderUrl(order.shopifyOrderId),
	};
}
