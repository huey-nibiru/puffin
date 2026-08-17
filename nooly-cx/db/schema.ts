import {
	pgTable,
	pgEnum,
	uuid,
	varchar,
	text,
	boolean,
	integer,
	numeric,
	timestamp,
	jsonb,
	uniqueIndex,
	index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

/* -------------------------------------------------------------------------- */
/*  ENUMS                                                                      */
/* -------------------------------------------------------------------------- */

// Who's allowed to sign in and what they can do once they're in.
// "admin" can invite/approve other users. "agent" can only approve/reject
// AI-proposed actions on tickets.
export const userRoleEnum = pgEnum("user_role", ["admin", "agent"]);

// Lifecycle of an invited login. Only "active" users can complete Google SSO.
export const userStatusEnum = pgEnum("user_status", [
	"invited",
	"active",
	"revoked",
]);

// Where an ingested email stands in the triage pipeline, BEFORE it becomes
// (or doesn't become) a ticket.
export const emailClassificationStatusEnum = pgEnum(
	"email_classification_status",
	[
		"unclassified", // just ingested from Gmail, not yet run through triage
		"processing", // AI is actively triaging it
		"ignored", // AI decided this isn't a support issue
		"needs_review", // AI wasn't confident enough either way; human decides
		"linked_to_ticket", // promoted — see ticket_id
	],
);

// Why an email was triaged as "ignored". Kept around for auditing/tuning the
// classifier, not just for silently dropping the row.
export const emailIgnoreReasonEnum = pgEnum("email_ignore_reason", [
	"order_confirmation",
	"marketing",
	"spam",
	"vendor",
	"out_of_office",
	"duplicate",
	"other",
]);

// Why the customer emailed in. Kept close to the categories called out in
// the sprint plan (damage, WISMO, missing items, broken discount codes).
export const ticketCategoryEnum = pgEnum("ticket_category", [
	"damaged_item",
	"refund_request",
	"wismo", // "where is my order"
	"missing_item",
	"discount_code_issue",
	"subscription_issue",
	"general_inquiry",
	"other",
]);

// A ticket only exists once triage has already decided an email is a real
// support issue, so the lifecycle starts at "analyzing" rather than "new" —
// the pre-ticket "just ingested" state now lives on emails.classificationStatus.
export const ticketStatusEnum = pgEnum("ticket_status", [
	"analyzing", // AI is working out category/order match/proposed action
	"awaiting_approval", // AI proposed an action, waiting on a human
	"approved", // human approved the action, execution pending
	"rejected", // human rejected the AI's proposed action
	"resolved", // action executed and customer replied to
	"closed",
]);

export const ticketPriorityEnum = pgEnum("ticket_priority", [
	"low",
	"normal",
	"high",
	"urgent",
]);

// Mirrors Shopify's own values so orders_cache rows can be upserted as-is.
export const shopifyFinancialStatusEnum = pgEnum("shopify_financial_status", [
	"pending",
	"authorized",
	"partially_paid",
	"paid",
	"partially_refunded",
	"refunded",
	"voided",
]);

export const shopifyFulfillmentStatusEnum = pgEnum(
	"shopify_fulfillment_status",
	[
		"fulfilled",
		"partially_fulfilled",
		"unfulfilled",
		"restocked",
		"scheduled",
		"on_hold",
		"request_declined",
	],
);

// What the AI is proposing to do about a ticket.
export const actionTypeEnum = pgEnum("action_type", [
	"issue_refund",
	"issue_replacement",
	"resend_item",
	"apply_discount_code",
	"fix_discount_code",
	"send_tracking_info",
	"send_info_reply", // no account changes, just an informational reply
	"escalate_to_human",
	"no_action_needed",
	"other",
]);

export const actionStatusEnum = pgEnum("action_status", [
	"pending_approval",
	"approved",
	"rejected",
	"executing",
	"executed",
	"failed",
]);

export const replyStatusEnum = pgEnum("reply_status", [
	"draft",
	"sent",
	"failed",
]);

// Who/what performed an audited event.
export const actorTypeEnum = pgEnum("actor_type", ["user", "agent", "system"]);

/* -------------------------------------------------------------------------- */
/*  USERS  (admins + approved support agents)                                 */
/* -------------------------------------------------------------------------- */

export const users = pgTable(
	"users",
	{
		id: uuid("id").defaultRandom().primaryKey(),

		email: varchar("email", { length: 320 }).notNull(),
		name: varchar("name", { length: 255 }),

		// Populated once they've actually completed Google SSO.
		googleId: varchar("google_id", { length: 255 }),
		avatarUrl: text("avatar_url"),

		role: userRoleEnum("role").notNull().default("agent"),
		status: userStatusEnum("status").notNull().default("invited"),

		// Who invited this person (self-referencing FK; null for the first admin).
		invitedBy: uuid("invited_by"),
		invitedAt: timestamp("invited_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		approvedAt: timestamp("approved_at", { withTimezone: true }),
		lastLoginAt: timestamp("last_login_at", { withTimezone: true }),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		// The allowlist check on login is just: does an active user with this
		// email exist.
		uniqueIndex("users_email_idx").on(table.email),
	],
);

/* -------------------------------------------------------------------------- */
/*  ORDERS_CACHE  (denormalized Shopify orders, synced for order matching)    */
/* -------------------------------------------------------------------------- */

export const ordersCache = pgTable(
	"orders_cache",
	{
		id: uuid("id").defaultRandom().primaryKey(),

		// Shopify's own identifiers — both matter. "Name" is the human-facing
		// order number (e.g. "#1042") customers reference in emails; "shopifyOrderId"
		// is the stable numeric/GID id used for API calls back to Shopify.
		shopifyOrderId: varchar("shopify_order_id", { length: 64 }).notNull(),
		orderName: varchar("order_name", { length: 32 }).notNull(),

		email: varchar("email", { length: 320 }).notNull(),
		phone: varchar("phone", { length: 64 }),

		financialStatus: shopifyFinancialStatusEnum("financial_status"),
		fulfillmentStatus: shopifyFulfillmentStatusEnum("fulfillment_status"),

		currency: varchar("currency", { length: 8 }).notNull().default("USD"),
		subtotal: numeric("subtotal", { precision: 10, scale: 2 }),
		shipping: numeric("shipping", { precision: 10, scale: 2 }),
		taxes: numeric("taxes", { precision: 10, scale: 2 }),
		total: numeric("total", { precision: 10, scale: 2 }),
		refundedAmount: numeric("refunded_amount", { precision: 10, scale: 2 }),
		outstandingBalance: numeric("outstanding_balance", {
			precision: 10,
			scale: 2,
		}),

		discountCode: varchar("discount_code", { length: 255 }),
		discountAmount: numeric("discount_amount", { precision: 10, scale: 2 }),

		shippingMethod: varchar("shipping_method", { length: 255 }),

		// Full Shopify line-item export (name, sku, qty, price, fulfillment
		// status per item, etc.) — kept as jsonb rather than a separate table
		// since it's read-only reference data, not something we mutate.
		// Vendor is intentionally NOT a top-level order column below: the
		// orders export lists "Vendor" per line item (a single order can
		// mix vendors), so it belongs inside each line item object here.
		lineItems: jsonb("line_items").notNull().default([]),

		billingAddress: jsonb("billing_address"),
		shippingAddress: jsonb("shipping_address"),

		tags: text("tags"),
		riskLevel: varchar("risk_level", { length: 32 }),
		note: text("note"),

		// Freeform key/value pairs a merchant or app attached to the order
		// (the export's "Note Attributes" column) — e.g. gift messages,
		// custom checkout fields. Shape: [{ name: string, value: string }].
		noteAttributes: jsonb("note_attributes").notNull().default([]),

		// Whether the customer opted into marketing emails at checkout.
		acceptsMarketing: boolean("accepts_marketing"),

		// Where the order originated — "web", "pos", "iphone", etc.
		source: varchar("source", { length: 64 }),

		paymentMethod: varchar("payment_method", { length: 255 }),
		paymentReference: varchar("payment_reference", { length: 255 }),
		// Some orders carry more than one payment reference (e.g. split
		// tenders); the export's plural "Payment References" column.
		paymentReferences: text("payment_references"),
		paymentId: varchar("payment_id", { length: 255 }),
		paymentTermsName: varchar("payment_terms_name", { length: 255 }),
		nextPaymentDueAt: timestamp("next_payment_due_at", {
			withTimezone: true,
		}),

		// Per-jurisdiction tax breakdown (the export's "Tax 1..5 Name/Value"
		// columns). Shape: [{ name: string, value: string }].
		taxLines: jsonb("tax_lines").notNull().default([]),
		duties: numeric("duties", { precision: 10, scale: 2 }),

		receiptNumber: varchar("receipt_number", { length: 64 }),

		// POS-specific fields — null for online-store orders.
		employee: varchar("employee", { length: 255 }),
		location: varchar("location", { length: 255 }),
		deviceId: varchar("device_id", { length: 64 }),

		shopifyCreatedAt: timestamp("shopify_created_at", { withTimezone: true }),
		paidAt: timestamp("paid_at", { withTimezone: true }),
		fulfilledAt: timestamp("fulfilled_at", { withTimezone: true }),
		cancelledAt: timestamp("cancelled_at", { withTimezone: true }),

		// When this row was last pulled/refreshed from Shopify's Admin API.
		syncedAt: timestamp("synced_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("orders_cache_shopify_order_id_idx").on(table.shopifyOrderId),
		index("orders_cache_email_idx").on(table.email),
		index("orders_cache_order_name_idx").on(table.orderName),
	],
);

/* -------------------------------------------------------------------------- */
/*  TICKETS  (business object — created only once triage confirms an email   */
/*  is a genuine support issue; this is what flows through the approval      */
/*  pipeline)                                                                 */
/* -------------------------------------------------------------------------- */

export const tickets = pgTable(
	"tickets",
	{
		id: uuid("id").defaultRandom().primaryKey(),

		// Convenience pointer to the Gmail thread this ticket originated from.
		// Not a dedup key — that lives on emails.gmailMessageId — but lets you
		// jump straight to "everything in this thread" without a join.
		gmailThreadId: varchar("gmail_thread_id", { length: 255 }).notNull(),

		customerEmail: varchar("customer_email", { length: 320 }).notNull(),
		customerName: varchar("customer_name", { length: 255 }),
		subject: text("subject"),

		category: ticketCategoryEnum("category"),
		status: ticketStatusEnum("status").notNull().default("analyzing"),
		priority: ticketPriorityEnum("priority").notNull().default("normal"),

		// Confirmed order match, copied over from the originating email's
		// candidate match at promotion time (see emails.candidateOrderId).
		orderId: uuid("order_id").references(() => ordersCache.id),
		orderMatchConfidence: numeric("order_match_confidence", {
			precision: 4,
			scale: 3,
		}), // 0.000–1.000

		// What the AI made of the issue, kept separate from the raw email body
		// so the UI can show "AI read this as..." without re-running analysis.
		aiSummary: text("ai_summary"),
		aiCategoryConfidence: numeric("ai_category_confidence", {
			precision: 4,
			scale: 3,
		}),

		// Human assigned to review/approve this ticket's proposed action.
		assignedTo: uuid("assigned_to").references(() => users.id),

		// Received time of the originating email — when the underlying issue
		// actually showed up, as opposed to createdAt (when the ticket row was
		// created, which may lag behind triage).
		openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
		resolvedAt: timestamp("resolved_at", { withTimezone: true }),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		index("tickets_status_idx").on(table.status),
		index("tickets_customer_email_idx").on(table.customerEmail),
		index("tickets_gmail_thread_id_idx").on(table.gmailThreadId),
		index("tickets_assigned_to_idx").on(table.assignedTo),
	],
);

/* -------------------------------------------------------------------------- */
/*  EMAILS  (raw ingestion layer — one row per inbound Gmail message, before  */
/*  triage decides ticket vs. ignore)                                        */
/* -------------------------------------------------------------------------- */

export const emails = pgTable(
	"emails",
	{
		id: uuid("id").defaultRandom().primaryKey(),

		// Dedup guard: Gmail ingestion is idempotent against this.
		gmailMessageId: varchar("gmail_message_id", { length: 255 }).notNull(),
		gmailThreadId: varchar("gmail_thread_id", { length: 255 }).notNull(),

		fromEmail: varchar("from_email", { length: 320 }).notNull(),
		fromName: varchar("from_name", { length: 255 }),
		toEmail: varchar("to_email", { length: 320 }),
		subject: text("subject"),

		bodyText: text("body_text"),
		bodyHtml: text("body_html"),

		receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),

		// Triage state. Starts unclassified on ingestion; the classifier moves
		// it to ignored / needs_review / linked_to_ticket.
		classificationStatus: emailClassificationStatusEnum("classification_status")
			.notNull()
			.default("unclassified"),
		ignoreReason: emailIgnoreReasonEnum("ignore_reason"),

		// Why the AI made the ignore/ticket call — kept even for ignored emails
		// so false negatives can be audited and the classifier tuned over time.
		aiClassificationReasoning: text("ai_classification_reasoning"),
		aiClassificationConfidence: numeric("ai_classification_confidence", {
			precision: 4,
			scale: 3,
		}),

		// Tentative order match found during triage — informs the classify
		// decision itself (e.g. "mentions a real order" is a strong support
		// signal). The confirmed match on the resulting ticket is copied from
		// here, not re-derived.
		candidateOrderId: uuid("candidate_order_id").references(
			() => ordersCache.id,
		),
		orderMatchConfidence: numeric("order_match_confidence", {
			precision: 4,
			scale: 3,
		}),

		// Set once this email is promoted into a ticket. Null for ignored
		// emails and for emails still awaiting triage.
		ticketId: uuid("ticket_id").references(() => tickets.id, {
			onDelete: "set null",
		}),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("emails_gmail_message_id_idx").on(table.gmailMessageId),
		index("emails_gmail_thread_id_idx").on(table.gmailThreadId),
		index("emails_classification_status_idx").on(table.classificationStatus),
		index("emails_ticket_id_idx").on(table.ticketId),
		index("emails_from_email_idx").on(table.fromEmail),
	],
);

/* -------------------------------------------------------------------------- */
/*  ACTIONS  (AI-proposed resolutions, gated on human approval)               */
/* -------------------------------------------------------------------------- */

export const actions = pgTable(
	"actions",
	{
		id: uuid("id").defaultRandom().primaryKey(),

		ticketId: uuid("ticket_id")
			.notNull()
			.references(() => tickets.id, { onDelete: "cascade" }),

		type: actionTypeEnum("type").notNull(),
		status: actionStatusEnum("status").notNull().default("pending_approval"),

		// Structured details of what this action will actually do, e.g.
		// { refundAmount: 12.99, orderId: "...", reason: "damaged bottle" }
		// Shape depends on `type`; validated at the application layer.
		payload: jsonb("payload").notNull().default({}),

		// Why the AI thinks this is the right call — shown to the reviewer.
		aiReasoning: text("ai_reasoning"),
		aiConfidence: numeric("ai_confidence", { precision: 4, scale: 3 }),

		// Human review trail.
		reviewedBy: uuid("reviewed_by").references(() => users.id),
		reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
		reviewNotes: text("review_notes"),

		// Execution trail (e.g. calling Shopify to actually issue the refund).
		executedAt: timestamp("executed_at", { withTimezone: true }),
		executionResult: jsonb("execution_result"),
		failureReason: text("failure_reason"),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		index("actions_ticket_id_idx").on(table.ticketId),
		index("actions_status_idx").on(table.status),
	],
);

/* -------------------------------------------------------------------------- */
/*  REPLIES  (outbound-only — agent/system messages sent on a ticket. Inbound */
/*  messages live in `emails`; a ticket's full timeline is the union of its   */
/*  emails and its replies, ordered by receivedAt/sentAt.)                    */
/* -------------------------------------------------------------------------- */

export const replies = pgTable(
	"replies",
	{
		id: uuid("id").defaultRandom().primaryKey(),

		ticketId: uuid("ticket_id")
			.notNull()
			.references(() => tickets.id, { onDelete: "cascade" }),

		// Set when this reply was generated as a consequence of an approved
		// action (e.g. the "your refund has been issued" email). Null for
		// ad-hoc outbound replies not tied to a specific action.
		actionId: uuid("action_id").references(() => actions.id),

		status: replyStatusEnum("status").notNull().default("draft"),

		// Null until actually sent via Gmail; used as a dedup guard the same
		// way emails.gmailMessageId is.
		gmailMessageId: varchar("gmail_message_id", { length: 255 }),

		fromEmail: varchar("from_email", { length: 320 }).notNull(),
		toEmail: varchar("to_email", { length: 320 }).notNull(),
		subject: text("subject"),
		bodyText: text("body_text"),
		bodyHtml: text("body_html"),

		// For outbound drafts awaiting a human to hit send.
		draftedBy: actorTypeEnum("drafted_by").notNull().default("agent"),
		approvedBy: uuid("approved_by").references(() => users.id),

		sentAt: timestamp("sent_at", { withTimezone: true }),
		failureReason: text("failure_reason"),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("replies_gmail_message_id_idx").on(table.gmailMessageId),
		index("replies_ticket_id_idx").on(table.ticketId),
		index("replies_action_id_idx").on(table.actionId),
	],
);

/* -------------------------------------------------------------------------- */
/*  AUDIT_LOG  (append-only trail — invites, approvals, executions, etc.)     */
/* -------------------------------------------------------------------------- */

export const auditLog = pgTable(
	"audit_log",
	{
		id: uuid("id").defaultRandom().primaryKey(),

		// Loosely-typed pointer rather than an FK, since a single audit trail
		// spans multiple entity tables (users, emails, tickets, actions, replies...).
		entityType: varchar("entity_type", { length: 64 }).notNull(),
		entityId: uuid("entity_id").notNull(),

		// e.g. "user.invited", "email.classified", "ticket.created",
		// "action.approved", "action.executed", "reply.sent"
		event: varchar("event", { length: 128 }).notNull(),

		actorType: actorTypeEnum("actor_type").notNull(),
		actorId: uuid("actor_id").references(() => users.id),

		// Freeform context: before/after values, error details, IPs, etc.
		metadata: jsonb("metadata").notNull().default({}),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		index("audit_log_entity_idx").on(table.entityType, table.entityId),
		index("audit_log_actor_id_idx").on(table.actorId),
		index("audit_log_created_at_idx").on(table.createdAt),
	],
);

/* -------------------------------------------------------------------------- */
/*  RELATIONS                                                                  */
/* -------------------------------------------------------------------------- */

export const usersRelations = relations(users, ({ one, many }) => ({
	invitedByUser: one(users, {
		fields: [users.invitedBy],
		references: [users.id],
		relationName: "user_invites",
	}),
	invitedUsers: many(users, { relationName: "user_invites" }),
	assignedTickets: many(tickets),
	reviewedActions: many(actions),
	approvedReplies: many(replies),
	auditEvents: many(auditLog),
}));

export const ordersCacheRelations = relations(ordersCache, ({ many }) => ({
	tickets: many(tickets),
	emails: many(emails),
}));

export const ticketsRelations = relations(tickets, ({ one, many }) => ({
	order: one(ordersCache, {
		fields: [tickets.orderId],
		references: [ordersCache.id],
	}),
	assignee: one(users, {
		fields: [tickets.assignedTo],
		references: [users.id],
	}),
	emails: many(emails),
	actions: many(actions),
	replies: many(replies),
}));

export const emailsRelations = relations(emails, ({ one }) => ({
	ticket: one(tickets, {
		fields: [emails.ticketId],
		references: [tickets.id],
	}),
	candidateOrder: one(ordersCache, {
		fields: [emails.candidateOrderId],
		references: [ordersCache.id],
	}),
}));

export const actionsRelations = relations(actions, ({ one, many }) => ({
	ticket: one(tickets, {
		fields: [actions.ticketId],
		references: [tickets.id],
	}),
	reviewer: one(users, {
		fields: [actions.reviewedBy],
		references: [users.id],
	}),
	replies: many(replies),
}));

export const repliesRelations = relations(replies, ({ one }) => ({
	ticket: one(tickets, {
		fields: [replies.ticketId],
		references: [tickets.id],
	}),
	action: one(actions, {
		fields: [replies.actionId],
		references: [actions.id],
	}),
	approver: one(users, {
		fields: [replies.approvedBy],
		references: [users.id],
	}),
}));

export const auditLogRelations = relations(auditLog, ({ one }) => ({
	actor: one(users, {
		fields: [auditLog.actorId],
		references: [users.id],
	}),
}));

/* -------------------------------------------------------------------------- */
/*  INFERRED TYPES                                                            */
/* -------------------------------------------------------------------------- */

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type OrderCache = typeof ordersCache.$inferSelect;
export type NewOrderCache = typeof ordersCache.$inferInsert;

export type Ticket = typeof tickets.$inferSelect;
export type NewTicket = typeof tickets.$inferInsert;

export type Email = typeof emails.$inferSelect;
export type NewEmail = typeof emails.$inferInsert;

export type Action = typeof actions.$inferSelect;
export type NewAction = typeof actions.$inferInsert;

export type Reply = typeof replies.$inferSelect;
export type NewReply = typeof replies.$inferInsert;

export type AuditLog = typeof auditLog.$inferSelect;
export type NewAuditLog = typeof auditLog.$inferInsert;
