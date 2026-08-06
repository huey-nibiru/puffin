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

export const ticketStatusEnum = pgEnum("ticket_status", [
	"new", // just ingested from Gmail, not yet analyzed
	"analyzing", // AI is working on it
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
	["fulfilled", "partial", "unfulfilled", "restocked"],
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

// Direction of an email in the thread tied to a ticket.
export const replyDirectionEnum = pgEnum("reply_direction", [
	"inbound", // from the customer
	"outbound", // from the agent/system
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
		lineItems: jsonb("line_items").notNull().default([]),

		billingAddress: jsonb("billing_address"),
		shippingAddress: jsonb("shipping_address"),

		tags: text("tags"),
		riskLevel: varchar("risk_level", { length: 32 }),
		note: text("note"),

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
/*  TICKETS  (one per customer issue, sourced from an inbound Gmail message)  */
/* -------------------------------------------------------------------------- */

export const tickets = pgTable(
	"tickets",
	{
		id: uuid("id").defaultRandom().primaryKey(),

		// Dedup guard: Gmail ingestion is idempotent against this.
		gmailMessageId: varchar("gmail_message_id", { length: 255 }).notNull(),
		gmailThreadId: varchar("gmail_thread_id", { length: 255 }).notNull(),

		customerEmail: varchar("customer_email", { length: 320 }).notNull(),
		customerName: varchar("customer_name", { length: 255 }),
		subject: text("subject"),

		// Raw inbound email content that kicked off the ticket.
		bodyText: text("body_text"),
		bodyHtml: text("body_html"),

		category: ticketCategoryEnum("category"),
		status: ticketStatusEnum("status").notNull().default("new"),
		priority: ticketPriorityEnum("priority").notNull().default("normal"),

		// Best-guess order match from orders_cache (nullable — not every email
		// references an order, and matching can fail/be ambiguous).
		orderId: uuid("order_id").references(() => ordersCache.id),
		orderMatchConfidence: numeric("order_match_confidence", {
			precision: 4,
			scale: 3,
		}), // 0.000–1.000

		// What the AI made of the email, kept separate from the raw body so the
		// UI can show "AI read this as..." without re-running analysis.
		aiSummary: text("ai_summary"),
		aiCategoryConfidence: numeric("ai_category_confidence", {
			precision: 4,
			scale: 3,
		}),

		// Human assigned to review/approve this ticket's proposed action.
		assignedTo: uuid("assigned_to").references(() => users.id),

		receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
		resolvedAt: timestamp("resolved_at", { withTimezone: true }),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("tickets_gmail_message_id_idx").on(table.gmailMessageId),
		index("tickets_status_idx").on(table.status),
		index("tickets_customer_email_idx").on(table.customerEmail),
		index("tickets_gmail_thread_id_idx").on(table.gmailThreadId),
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
/*  REPLIES  (the actual email thread — inbound + outbound messages)          */
/* -------------------------------------------------------------------------- */

export const replies = pgTable(
	"replies",
	{
		id: uuid("id").defaultRandom().primaryKey(),

		ticketId: uuid("ticket_id")
			.notNull()
			.references(() => tickets.id, { onDelete: "cascade" }),

		// Set when this reply was generated as a consequence of an approved
		// action (e.g. the "your refund has been issued" email). Null for the
		// customer's original inbound message or unrelated follow-ups.
		actionId: uuid("action_id").references(() => actions.id),

		direction: replyDirectionEnum("direction").notNull(),
		status: replyStatusEnum("status").notNull().default("draft"),

		// Null until actually sent via Gmail; used as a dedup guard the same
		// way tickets.gmailMessageId is.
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
		// spans multiple entity tables (users, tickets, actions, replies...).
		entityType: varchar("entity_type", { length: 64 }).notNull(),
		entityId: uuid("entity_id").notNull(),

		// e.g. "user.invited", "user.approved", "action.approved",
		// "action.executed", "reply.sent"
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
	actions: many(actions),
	replies: many(replies),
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

export type Action = typeof actions.$inferSelect;
export type NewAction = typeof actions.$inferInsert;

export type Reply = typeof replies.$inferSelect;
export type NewReply = typeof replies.$inferInsert;

export type AuditLog = typeof auditLog.$inferSelect;
export type NewAuditLog = typeof auditLog.$inferInsert;
