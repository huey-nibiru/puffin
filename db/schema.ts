import {
	pgTable,
	pgEnum,
	boolean,
	uuid,
	varchar,
	text,
	integer,
	numeric,
	timestamp,
	jsonb,
	uniqueIndex,
	index,
	primaryKey,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

/* -------------------------------------------------------------------------- */
/*  ENUMS                                                                      */
/* -------------------------------------------------------------------------- */

// Who's allowed to sign in and what they can do once they're in.
// "admin" can invite/approve other users. A membership trigger rejects a new
// agent email unless app.user_id is an active admin of that workspace.
// "agent" can only approve/reject AI-proposed actions on tickets.
export const userRoleEnum = pgEnum("user_role", ["admin", "agent"]);

// Lifecycle of an invited login. Invited and active people can sign in.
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
// the sprint plan (damage, WISMO, refund request, missing items, general).
export const ticketCategoryEnum = pgEnum("ticket_category", [
	"damaged_item",
	"refund_request",
	"wismo", // "where is my order"
	"missing_item",
	"general_inquiry",
	"other",
]);

// Queue lifecycle. Action approval still lives on actions.status — this
// column is only "where the ticket sits" in the working view.
export const ticketStatusEnum = pgEnum("ticket_status", [
	"open", // needs attention, live in the queue
	"closed", // resolved or doesn't need a reply; out of the working view
	"snoozed", // set aside until it resurfaces (waiting on customer/supplier/etc.)
	"spam", // marked as spam; excluded from the queue and must not trigger rules
	"trash", // removed from normal views; must not trigger rules
]);

export const ticketPriorityEnum = pgEnum("ticket_priority", [
	"low",
	"normal",
	"high",
	"urgent",
]);

// What the AI is proposing to do about a ticket.
export const actionTypeEnum = pgEnum("action_type", [
	"issue_refund",
	"issue_replacement",
	"cancel_order",
	"manage_subscription",
	"send_tracking_info",
	"send_info_reply", // no account changes, just an informational reply
	"escalate_to_human",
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

export const memoKindEnum = pgEnum("memo_kind", [
	"product",
	"operation",
	"logistics",
]);

/* -------------------------------------------------------------------------- */
/*  WORKSPACES  (one Shopify store)                                           */
/* -------------------------------------------------------------------------- */

export const workspaces = pgTable(
	"workspaces",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		slug: varchar("slug", { length: 64 }).notNull(),
		name: varchar("name", { length: 255 }).notNull(),
		supportFromName: varchar("support_from_name", { length: 255 }).notNull(),
		supportFromEmail: varchar("support_from_email", { length: 320 }).notNull(),
		ticketPrefix: varchar("ticket_prefix", { length: 32 }).notNull(),
		signature: text("signature").notNull(),
		playbook: text("playbook").notNull().default(""),
		generalRules: text("general_rules").notNull().default(""),
		agentConfig: jsonb("agent_config").notNull().default({
			enabled: true,
			wismo: true,
			generalInquiry: true,
			damagedItem: true,
			missingItem: true,
			refundRequest: true,
			refundCapCents: null,
			refundMaxPercent: null,
			dailyRefundCapCents: null,
			dailyRefundCount: null,
			replacementCapCents: null,
			dailyReplacementCount: null,
			dailyReplacementCapCents: null,
			requireApproval: true,
			actions: {
				issue_refund: true,
				issue_replacement: true,
				cancel_order: true,
				manage_subscription: true,
				send_tracking_info: true,
				send_info_reply: true,
				escalate_to_human: true,
			},
		}),
		catalog: jsonb("catalog"),
		formBrand: jsonb("form_brand"),
		shopifyShopDomain: varchar("shopify_shop_domain", { length: 255 }),
		shopifyAccessToken: text("shopify_access_token"),
		shopifyRefreshToken: text("shopify_refresh_token"),
		shopifyScope: text("shopify_scope"),
		shopifyTokenExpiresAt: timestamp("shopify_token_expires_at", {
			withTimezone: true,
		}),
		gmailMailbox: varchar("gmail_mailbox", { length: 320 }),
		gmailConnected: boolean("gmail_connected").notNull().default(false),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("workspaces_slug_idx").on(table.slug),
		uniqueIndex("workspaces_shopify_shop_domain_idx").on(table.shopifyShopDomain),
	],
);

/** Tenant tables default this from the transaction-local workspace setting. */
export function tenantWorkspaceId() {
	return uuid("workspace_id")
		.notNull()
		.default(sql`NULLIF(current_setting('app.workspace_id', true), '')::uuid`)
		.references(() => workspaces.id, { onDelete: "cascade" });
}

/* -------------------------------------------------------------------------- */
/*  USERS  (admins + approved support agents)                                 */
/* -------------------------------------------------------------------------- */

export const users = pgTable(
	"users",
	{
		id: uuid("id").defaultRandom().primaryKey(),

		email: varchar("email", { length: 320 }).notNull(),
		name: varchar("name", { length: 255 }),

		// Set when they sign in with Google. Null for password-only accounts.
		googleId: varchar("google_id", { length: 255 }),
		avatarUrl: text("avatar_url"),
		// scrypt hash. Null until an admin or the person sets a password.
		passwordHash: text("password_hash"),

		role: userRoleEnum("role").notNull().default("agent"),
		status: userStatusEnum("status").notNull().default("invited"),

		// Who invited this person (self-referencing FK; null for the first admin).
		invitedBy: uuid("invited_by"),
		invitedAt: timestamp("invited_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		approvedAt: timestamp("approved_at", { withTimezone: true }),
		lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
		colorTheme: varchar("color_theme", { length: 32 }).notNull().default("earth"),

		// Cached agent KPIs. Targets are config; the rest are updated as the
		// agent claims, reviews, and closes tickets.
		ticketsClosedCount: integer("tickets_closed_count").notNull().default(0),
		avgHandleMinutes: numeric("avg_handle_minutes", {
			precision: 8,
			scale: 2,
		}),
		aiOverrideRate: numeric("ai_override_rate", {
			precision: 4,
			scale: 3,
		})
			.notNull()
			.default("0"),
		// Denominator for aiOverrideRate. Not a public KPI.
		actionsReviewedCount: integer("actions_reviewed_count").notNull().default(0),
		refundsApprovedCents: integer("refunds_approved_cents").notNull().default(0),
		openClaimedCount: integer("open_claimed_count").notNull().default(0),
		closeTargetDaily: integer("close_target_daily").notNull().default(20),
		maxOpenTickets: integer("max_open_tickets").notNull().default(15),

		// Slack user token from Sign in with Slack. Posts and channel lists
		// run as this agent, in the workspace saved on slack_installations.
		slackUserId: varchar("slack_user_id", { length: 32 }),
		slackTeamId: varchar("slack_team_id", { length: 32 }),
		slackAccessToken: text("slack_access_token"),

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
		uniqueIndex("users_slack_user_id_idx").on(table.slackUserId),
	],
);

/* -------------------------------------------------------------------------- */
/*  MEMBERSHIPS  (which stores a person can open, and as whom)               */
/*  Granting role "agent" is admin-only. See enforce_admin_agent_grant.      */
/* -------------------------------------------------------------------------- */

export const memberships = pgTable(
	"memberships",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: uuid("workspace_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		role: userRoleEnum("role").notNull().default("agent"),
		status: userStatusEnum("status").notNull().default("invited"),
		invitedBy: uuid("invited_by").references(() => users.id, {
			onDelete: "set null",
		}),
		invitedAt: timestamp("invited_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		approvedAt: timestamp("approved_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("memberships_workspace_user_idx").on(
			table.workspaceId,
			table.userId,
		),
		index("memberships_user_idx").on(table.userId),
	],
);

/** Code emailed before a new signup becomes an active admin. No user row yet. */
export const signupConfirmations = pgTable("signup_confirmations", {
	email: varchar("email", { length: 320 }).primaryKey(),
	codeHash: text("code_hash").notNull(),
	attempts: integer("attempts").notNull().default(0),
	expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Code emailed to an existing account before its password is replaced. */
export const passwordResetCodes = pgTable("password_reset_codes", {
	email: varchar("email", { length: 320 }).primaryKey(),
	codeHash: text("code_hash").notNull(),
	attempts: integer("attempts").notNull().default(0),
	expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One-time code emailed to an admin before this account is deleted. */
export const accountDeletionCodes = pgTable(
	"account_deletion_codes",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: uuid("workspace_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		codeHash: text("code_hash").notNull(),
		attempts: integer("attempts").notNull().default(0),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		index("account_deletion_codes_workspace_user_idx").on(
			table.workspaceId,
			table.userId,
			table.createdAt,
		),
	],
);

/* -------------------------------------------------------------------------- */
/*  SLACK  (one install per support workspace)                                */
/* -------------------------------------------------------------------------- */

export const slackInstallations = pgTable(
	"slack_installations",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),
		teamId: varchar("team_id", { length: 32 }).notNull(),
		teamName: varchar("team_name", { length: 255 }),
		botAccessToken: text("bot_access_token"),
		// Set from Integrations → Disconnect. Hides the env token until Connect.
		disconnected: boolean("disconnected").notNull().default(false),
		installedBy: uuid("installed_by").references(() => users.id, {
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
		uniqueIndex("slack_installations_workspace_team_idx").on(
			table.workspaceId,
			table.teamId,
		),
	],
);

/* -------------------------------------------------------------------------- */
/*  INTEGRATION_ENV  (admin-managed tokens; override process.env)            */
/* -------------------------------------------------------------------------- */

export const integrationEnv = pgTable(
	"integration_env",
	{
		workspaceId: tenantWorkspaceId(),
		key: varchar("key", { length: 64 }).notNull(),
		value: text("value").notNull(),
		updatedBy: uuid("updated_by").references(() => users.id, {
			onDelete: "set null",
		}),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		primaryKey({ columns: [table.workspaceId, table.key] }),
		index("integration_env_workspace_idx").on(table.workspaceId),
	],
);

/* -------------------------------------------------------------------------- */
/*  SHOPIFY_SELECTED_APPS  (apps picked from the store on Integrations)      */
/* -------------------------------------------------------------------------- */

export const shopifySelectedApps = pgTable(
	"shopify_selected_apps",
	{
		workspaceId: tenantWorkspaceId(),
		appId: varchar("app_id", { length: 255 }).notNull(),
		handle: varchar("handle", { length: 255 }).notNull(),
		title: varchar("title", { length: 255 }).notNull(),
		iconUrl: text("icon_url"),
		selectedBy: uuid("selected_by").references(() => users.id, {
			onDelete: "set null",
		}),
		selectedAt: timestamp("selected_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [primaryKey({ columns: [table.workspaceId, table.appId] })],
);

/* -------------------------------------------------------------------------- */
/*  TICKETS  (business object — created when triage treats an email as a     */
/*  support issue, or isn't confident enough to ignore it. This is what      */
/*  flows through the approval pipeline)                                      */
/* -------------------------------------------------------------------------- */

export const tickets = pgTable(
	"tickets",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

		// Convenience pointer to the Gmail thread this ticket originated from.
		// Not a dedup key — that lives on emails.gmailMessageId — but lets you
		// jump straight to "everything in this thread" without a join.
		gmailThreadId: varchar("gmail_thread_id", { length: 255 }).notNull(),

		customerEmail: varchar("customer_email", { length: 320 }).notNull(),
		customerName: varchar("customer_name", { length: 255 }),
		// Shopify customer used for the profile sidebar when the ticket
		// sender doesn't match the store account (or no order is linked).
		shopifyCustomerEmail: varchar("shopify_customer_email", { length: 320 }),

		// Body of the originating email, copied at promotion: plain text,
		// or text extracted from HTML when the plain part is missing.
		// Not the Gmail subject line — that stays on emails.
		message: text("message"),

		category: ticketCategoryEnum("category"),
		status: ticketStatusEnum("status").notNull().default("open"),
		priority: ticketPriorityEnum("priority").notNull().default("normal"),

		// Shopify order id (numeric, e.g. "5723904393286") matched via the
		// Admin API against the sender's email. Copied from the originating
		// email's candidate at promotion. Null when nothing matched.
		orderId: varchar("order_id", { length: 64 }),
		orderMatchConfidence: numeric("order_match_confidence", {
			precision: 4,
			scale: 3,
		}), // 0.000–1.000

		// Internal note for the reviewing agent. Not sent to the customer.
		remarks: text("remarks"),

		// What the AI made of the issue, kept separate from the raw email body
		// so the UI can show "AI read this as..." without re-running analysis.
		aiSummary: text("ai_summary"),

		// Damage photo check and which-bottles state. Null when the ticket is
		// not a damage case. Agent override lives on this object too.
		damageIntake: jsonb("damage_intake"),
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
		index("tickets_workspace_status_idx").on(table.workspaceId, table.status),
		index("tickets_workspace_gmail_thread_idx").on(
			table.workspaceId,
			table.gmailThreadId,
		),
		index("tickets_status_idx").on(table.status),
		index("tickets_customer_email_idx").on(table.customerEmail),
		index("tickets_customer_email_lower_idx").on(
			sql`lower(${table.customerEmail})`,
		),
		index("tickets_gmail_thread_id_idx").on(table.gmailThreadId),
		index("tickets_assigned_to_idx").on(table.assignedTo),
		index("tickets_status_assigned_to_idx").on(table.status, table.assignedTo),
		index("tickets_status_opened_at_idx").on(table.status, table.openedAt),
		index("tickets_status_updated_at_idx").on(table.status, table.updatedAt),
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
		workspaceId: tenantWorkspaceId(),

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

		// Triage state. Starts unclassified on ingestion. A confident
		// non-support message becomes ignored; support requests and
		// low-confidence (needs_review) messages are promoted and become
		// linked_to_ticket.
		classificationStatus: emailClassificationStatusEnum("classification_status")
			.notNull()
			.default("unclassified"),
		ignoreReason: emailIgnoreReasonEnum("ignore_reason"),
		// Queue section for mail that has not been opened as a ticket.
		// Null stays in Open. A ticket on the thread still owns the section.
		queueStatus: ticketStatusEnum("queue_status"),

		// Why the AI made the ignore/ticket call — kept even for ignored emails
		// so false negatives can be audited and the classifier tuned over time.
		aiClassificationReasoning: text("ai_classification_reasoning"),
		aiClassificationConfidence: numeric("ai_classification_confidence", {
			precision: 4,
			scale: 3,
		}),

		// Tentative Shopify order id found during triage by looking up
		// orders for the sender's email. Informs the classify decision
		// (e.g. "mentions a real order" is a strong support signal). The
		// confirmed match on the resulting ticket is copied from here.
		candidateOrderId: varchar("candidate_order_id", { length: 64 }),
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
		index("emails_workspace_classification_idx").on(
			table.workspaceId,
			table.classificationStatus,
		),
		index("emails_gmail_thread_id_idx").on(table.gmailThreadId),
		index("emails_gmail_thread_id_received_at_idx").on(
			table.gmailThreadId,
			table.receivedAt,
		),
		index("emails_classification_status_idx").on(table.classificationStatus),
		index("emails_ticket_id_idx").on(table.ticketId),
		index("emails_ticket_id_received_at_idx").on(
			table.ticketId,
			table.receivedAt,
		),
		index("emails_from_email_idx").on(table.fromEmail),
		index("emails_queue_status_thread_idx").on(
			table.queueStatus,
			table.gmailThreadId,
		),
	],
);

/* -------------------------------------------------------------------------- */
/*  ORDER UPDATES  (Shopify Flow / system notifications about orders. Agents  */
/*  review these and optionally open a support ticket — not an email inbox.)  */
/* -------------------------------------------------------------------------- */

export const orderUpdateTypeEnum = pgEnum("order_update_type", [
	"potential_damage",
]);

export const orderUpdateStatusEnum = pgEnum("order_update_status", [
	"new",
	"ticketed",
	"dismissed",
]);

export const orderUpdates = pgTable(
	"order_updates",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

		type: orderUpdateTypeEnum("type").notNull(),
		status: orderUpdateStatusEnum("status").notNull().default("new"),

		// Shopify order id (numeric string) when matched; null if lookup failed.
		orderId: varchar("order_id", { length: 64 }),
		orderName: varchar("order_name", { length: 64 }).notNull(),

		customerEmail: varchar("customer_email", { length: 320 }),
		customerName: varchar("customer_name", { length: 255 }),

		summary: text("summary").notNull(),

		// Source Flow email, when the alert arrived via Gmail.
		emailId: uuid("email_id").references(() => emails.id, {
			onDelete: "set null",
		}),

		// Set once an agent opens a ticket from this update.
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
		index("order_updates_status_created_at_idx").on(
			table.status,
			table.createdAt,
		),
		index("order_updates_order_id_idx").on(table.orderId),
		index("order_updates_email_id_idx").on(table.emailId),
		index("order_updates_ticket_id_idx").on(table.ticketId),
		uniqueIndex("order_updates_email_id_unique_idx").on(table.emailId),
	],
);

/* -------------------------------------------------------------------------- */
/*  ATTACHMENTS  (files customers sent in — stored in S3, not on emails.     */
/*  One row per file; pull via emailId, or via ticketId once promoted.)       */
/* -------------------------------------------------------------------------- */

export const attachments = pgTable(
	"attachments",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

		// The inbound email this file arrived on. Null only if we later
		// attach files from a non-email source (e.g. the public form).
		emailId: uuid("email_id").references(() => emails.id, {
			onDelete: "cascade",
		}),

		// Copied from the parent email at promotion. Null while the email
		// is still in triage, or if the email was ignored.
		ticketId: uuid("ticket_id").references(() => tickets.id, {
			onDelete: "set null",
		}),

		s3Bucket: text("s3_bucket").notNull(),
		s3Key: text("s3_key").notNull(),
		contentType: text("content_type").notNull(),
		fileSizeBytes: integer("file_size_bytes"),
		originalFilename: text("original_filename"),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		index("attachments_email_id_idx").on(table.emailId),
		index("attachments_ticket_id_idx").on(table.ticketId),
		uniqueIndex("attachments_s3_bucket_key_idx").on(
			table.s3Bucket,
			table.s3Key,
		),
	],
);

/* -------------------------------------------------------------------------- */
/*  ACTIONS  (AI-proposed resolutions, gated on human approval)               */
/* -------------------------------------------------------------------------- */

export const actions = pgTable(
	"actions",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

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
		index("actions_ticket_id_created_at_idx").on(table.ticketId, table.createdAt),
		index("actions_ticket_id_pending_idx")
			.on(table.ticketId)
			.where(sql`${table.status} = 'pending_approval'`),
		index("actions_status_idx").on(table.status),
	],
);

/* -------------------------------------------------------------------------- */
/*  AGENT GUIDANCE  (criteria: when a case matches and what to do)            */
/* -------------------------------------------------------------------------- */

export const agentGuidance = pgTable(
	"agent_guidance",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),
		slug: varchar("slug", { length: 64 }).notNull(),
		name: varchar("name", { length: 160 }).notNull(),
		trigger: text("trigger").notNull(),
		instructions: text("instructions").notNull(),
		escalation: text("escalation").notNull().default(""),
		enabled: boolean("enabled").notNull().default(true),
		requiresApproval: boolean("requires_approval").notNull().default(true),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("agent_guidance_workspace_slug_idx").on(
			table.workspaceId,
			table.slug,
		),
		index("agent_guidance_workspace_id_idx").on(table.workspaceId),
	],
);

/* -------------------------------------------------------------------------- */
/*  MEMOS  (context an agent can use to draft a customer reply)              */
/* -------------------------------------------------------------------------- */

export const memos = pgTable(
	"memos",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		title: varchar("title", { length: 160 }).notNull(),
		kind: memoKindEnum("kind").notNull(),
		context: text("context").notNull(),
		active: boolean("active").notNull().default(true),
		createdBy: uuid("created_by").references(() => users.id, {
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
		index("memos_active_updated_at_idx").on(table.active, table.updatedAt),
	],
);

/* -------------------------------------------------------------------------- */
/*  CUSTOMER CONTEXT  (one row per person who wrote in, plus a ledger of     */
/*  each classified inbound email so the same message is never counted twice) */
/* -------------------------------------------------------------------------- */

export const customerContexts = pgTable(
	"customer_contexts",
	{
		email: varchar("email", { length: 320 }).primaryKey(),
		emailCount: integer("email_count").notNull().default(0),
		countsByType: jsonb("counts_by_type")
			.$type<Record<string, number>>()
			.notNull()
			.default({}),
		kind: text("kind"),
		summary: text("summary"),
		comparison: text("comparison"),
		habits: jsonb("habits").$type<string[]>().notNull().default([]),
		shopifySnapshot: jsonb("shopify_snapshot"),
		portraitUpdatedAt: timestamp("portrait_updated_at", { withTimezone: true }),
		stale: boolean("stale").notNull().default(true),
		firstEmailAt: timestamp("first_email_at", { withTimezone: true }),
		lastEmailAt: timestamp("last_email_at", { withTimezone: true }),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		index("customer_contexts_stale_updated_at_idx")
			.on(table.updatedAt)
			.where(sql`${table.stale} = true`),
	],
);

export const customerContextEmails = pgTable(
	"customer_context_emails",
	{
		emailId: uuid("email_id")
			.primaryKey()
			.references(() => emails.id, { onDelete: "cascade" }),
		customerEmail: varchar("customer_email", { length: 320 }).notNull(),
		emailType: varchar("email_type", { length: 64 }).notNull(),
		followUp: boolean("follow_up").notNull().default(false),
		receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
	},
	(table) => [
		index("customer_context_emails_customer_email_idx").on(table.customerEmail),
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
		workspaceId: tenantWorkspaceId(),

		// Null when an agent replies on a thread that triage has not promoted
		// to a ticket. The Gmail thread id still ties the message to the conversation.
		ticketId: uuid("ticket_id").references(() => tickets.id, {
			onDelete: "cascade",
		}),

		gmailThreadId: varchar("gmail_thread_id", { length: 255 }),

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

		// System text before an agent edit. Send overwrites body_text, so this
		// is what we compare against the message that actually went out.
		originalBodyText: text("original_body_text"),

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
		index("replies_gmail_thread_id_idx").on(table.gmailThreadId),
		index("replies_ticket_id_idx").on(table.ticketId),
		index("replies_ticket_id_created_at_idx").on(table.ticketId, table.createdAt),
		index("replies_ticket_id_status_idx").on(table.ticketId, table.status),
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
		workspaceId: tenantWorkspaceId(),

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

export const ticketsRelations = relations(tickets, ({ one, many }) => ({
	assignee: one(users, {
		fields: [tickets.assignedTo],
		references: [users.id],
	}),
	emails: many(emails),
	actions: many(actions),
	replies: many(replies),
	attachments: many(attachments),
}));

export const emailsRelations = relations(emails, ({ one, many }) => ({
	ticket: one(tickets, {
		fields: [emails.ticketId],
		references: [tickets.id],
	}),
	attachments: many(attachments),
	orderUpdate: one(orderUpdates, {
		fields: [emails.id],
		references: [orderUpdates.emailId],
	}),
}));

export const orderUpdatesRelations = relations(orderUpdates, ({ one }) => ({
	email: one(emails, {
		fields: [orderUpdates.emailId],
		references: [emails.id],
	}),
	ticket: one(tickets, {
		fields: [orderUpdates.ticketId],
		references: [tickets.id],
	}),
}));

export const attachmentsRelations = relations(attachments, ({ one }) => ({
	email: one(emails, {
		fields: [attachments.emailId],
		references: [emails.id],
	}),
	ticket: one(tickets, {
		fields: [attachments.ticketId],
		references: [tickets.id],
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

export const memosRelations = relations(memos, ({ one }) => ({
	author: one(users, {
		fields: [memos.createdBy],
		references: [users.id],
	}),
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
/*  HELPDESK ANALYTICS                                                         */
/*  Workspaces are accounts. These tables back the Home dashboard.            */
/* -------------------------------------------------------------------------- */

export const contactReasons = pgTable(
	"contact_reasons",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		name: varchar("name", { length: 120 }).notNull(),
		position: integer("position").notNull().default(0),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("contact_reasons_account_name_idx").on(table.accountId, table.name),
	],
);

export const stores = pgTable(
	"stores",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		name: varchar("name", { length: 255 }).notNull(),
		domain: varchar("domain", { length: 255 }).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("stores_account_domain_idx").on(table.accountId, table.domain),
	],
);

export const inboxes = pgTable(
	"inboxes",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		name: varchar("name", { length: 120 }).notNull(),
		channelType: varchar("channel_type", { length: 32 }).notNull().default("email"),
		emailAddress: varchar("email_address", { length: 320 }),
		status: varchar("status", { length: 32 }).notNull().default("incomplete"),
		storeId: uuid("store_id").references(() => stores.id, { onDelete: "set null" }),
		outgoingPaused: boolean("outgoing_paused").notNull().default(false),
		senderNameType: varchar("sender_name_type", { length: 32 })
			.notNull()
			.default("friendly"),
		bccEmail: varchar("bcc_email", { length: 320 }),
		addBusinessName: boolean("add_business_name").notNull().default(false),
		agentSignaturesEnabled: boolean("agent_signatures_enabled")
			.notNull()
			.default(true),
		aiSignatureEnabled: boolean("ai_signature_enabled").notNull().default(true),
		aiSignature: text("ai_signature"),
		autoAssignment: boolean("auto_assignment").notNull().default(false),
		reassignReopenedOffline: boolean("reassign_reopened_offline")
			.notNull()
			.default(false),
		mergeDuplicateEmails: boolean("merge_duplicate_emails").notNull().default(false),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("inboxes_account_name_idx").on(table.accountId, table.name),
		index("inboxes_account_status_idx").on(table.accountId, table.status),
	],
);

export const inboxMembers = pgTable(
	"inbox_members",
	{
		inboxId: uuid("inbox_id")
			.notNull()
			.references(() => inboxes.id, { onDelete: "cascade" }),
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
	},
	(table) => [primaryKey({ columns: [table.inboxId, table.userId] })],
);

export const inboxBusinessHours = pgTable("inbox_business_hours", {
	inboxId: uuid("inbox_id")
		.primaryKey()
		.references(() => inboxes.id, { onDelete: "cascade" }),
	enabled: boolean("enabled").notNull().default(false),
	timezone: varchar("timezone", { length: 64 }).notNull().default("America/New_York"),
	schedule: jsonb("schedule").notNull().default({}),
	outOfHoursMessage: text("out_of_hours_message").notNull().default(""),
});

export const inboxCsatSettings = pgTable("inbox_csat_settings", {
	inboxId: uuid("inbox_id")
		.primaryKey()
		.references(() => inboxes.id, { onDelete: "cascade" }),
	enabled: boolean("enabled").notNull().default(false),
	logoUrl: text("logo_url"),
	brandColor: varchar("brand_color", { length: 7 }),
	header: varchar("header", { length: 200 }),
	messageHtml: text("message_html").notNull().default(""),
	ratingWords: text("rating_words").array(),
	sendingDelayMinutes: integer("sending_delay_minutes").notNull().default(0),
	ratingChangeWindowMinutes: integer("rating_change_window_minutes")
		.notNull()
		.default(10),
	reviewRoutingEnabled: boolean("review_routing_enabled").notNull().default(false),
	positiveRedirectUrl: text("positive_redirect_url"),
	positiveQueryParams: jsonb("positive_query_params").notNull().default([]),
	negativeRedirectUrl: text("negative_redirect_url"),
	negativeQueryParams: jsonb("negative_query_params").notNull().default([]),
	allowedLabelIds: uuid("allowed_label_ids").array(),
	excludedSenders: text("excluded_senders").array(),
});

export const outboundQueue = pgTable(
	"outbound_queue",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		inboxId: uuid("inbox_id")
			.notNull()
			.references(() => inboxes.id, { onDelete: "cascade" }),
		payload: jsonb("payload").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		flushedAt: timestamp("flushed_at", { withTimezone: true }),
	},
	(table) => [index("outbound_queue_inbox_idx").on(table.inboxId)],
);

export const csatSurveys = pgTable(
	"csat_surveys",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		inboxId: uuid("inbox_id")
			.notNull()
			.references(() => inboxes.id, { onDelete: "cascade" }),
		ticketId: uuid("ticket_id")
			.notNull()
			.references(() => tickets.id, { onDelete: "cascade" }),
		sendAt: timestamp("send_at", { withTimezone: true }).notNull(),
		status: varchar("status", { length: 16 }).notNull().default("scheduled"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("csat_surveys_inbox_ticket_idx").on(table.inboxId, table.ticketId),
	],
);

export const labels = pgTable(
	"labels",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		name: varchar("name", { length: 120 }).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [uniqueIndex("labels_account_name_idx").on(table.accountId, table.name)],
);

export const teams = pgTable(
	"teams",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		name: varchar("name", { length: 120 }).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [index("teams_account_idx").on(table.accountId)],
);

export const teamMembers = pgTable(
	"team_members",
	{
		teamId: uuid("team_id")
			.notNull()
			.references(() => teams.id, { onDelete: "cascade" }),
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
	},
	(table) => [primaryKey({ columns: [table.teamId, table.userId] })],
);

export const conversations = pgTable(
	"conversations",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		inboxId: uuid("inbox_id").references(() => inboxes.id, { onDelete: "set null" }),
		assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
		status: varchar("status", { length: 16 }).notNull().default("open"),
		contactReasonId: uuid("contact_reason_id").references(() => contactReasons.id, {
			onDelete: "set null",
		}),
		createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		firstCustomerMessageAt: timestamp("first_customer_message_at", {
			withTimezone: true,
		}),
		firstAgentReplyAt: timestamp("first_agent_reply_at", { withTimezone: true }),
		resolvedAt: timestamp("resolved_at", { withTimezone: true }),
		handledByAi: boolean("handled_by_ai").notNull().default(false),
		escalatedToHumanAt: timestamp("escalated_to_human_at", { withTimezone: true }),
		imported: boolean("imported").notNull().default(false),
		agentReplyCount: integer("agent_reply_count").notNull().default(0),
		hasAiReply: boolean("has_ai_reply").notNull().default(false),
		hasHumanReply: boolean("has_human_reply").notNull().default(false),
	},
	(table) => [
		index("conversations_account_created_idx").on(table.accountId, table.createdAt),
		index("conversations_account_resolved_idx").on(table.accountId, table.resolvedAt),
	],
);

export const messages = pgTable(
	"messages",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		conversationId: uuid("conversation_id")
			.notNull()
			.references(() => conversations.id, { onDelete: "cascade" }),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		direction: varchar("direction", { length: 16 }).notNull(),
		senderType: varchar("sender_type", { length: 16 }).notNull(),
		senderId: uuid("sender_id").references(() => users.id, { onDelete: "set null" }),
		isInternalNote: boolean("is_internal_note").notNull().default(false),
		createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index("messages_conversation_created_idx").on(
			table.conversationId,
			table.createdAt,
		),
		index("messages_account_created_idx").on(table.accountId, table.createdAt),
	],
);

export const csatRatings = pgTable(
	"csat_ratings",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		conversationId: uuid("conversation_id")
			.notNull()
			.references(() => conversations.id, { onDelete: "cascade" }),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		agentId: uuid("agent_id").references(() => users.id, { onDelete: "set null" }),
		rating: integer("rating").notNull(),
		comment: text("comment"),
		createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index("csat_ratings_account_created_idx").on(table.accountId, table.createdAt),
	],
);

export const conversationLabels = pgTable(
	"conversation_labels",
	{
		conversationId: uuid("conversation_id")
			.notNull()
			.references(() => conversations.id, { onDelete: "cascade" }),
		labelId: uuid("label_id")
			.notNull()
			.references(() => labels.id, { onDelete: "cascade" }),
	},
	(table) => [
		primaryKey({ columns: [table.conversationId, table.labelId] }),
		index("conversation_labels_label_idx").on(table.labelId),
	],
);

export const businessHours = pgTable("business_hours", {
	accountId: uuid("account_id")
		.primaryKey()
		.references(() => workspaces.id, { onDelete: "cascade" }),
	timezone: varchar("timezone", { length: 64 }).notNull().default("America/New_York"),
	schedule: jsonb("schedule").notNull(),
	holidays: jsonb("holidays").notNull().default([]),
});

export const dashboards = pgTable(
	"dashboards",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		ownerId: uuid("owner_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		name: varchar("name", { length: 160 }).notNull(),
		description: text("description"),
		isDefault: boolean("is_default").notNull().default(false),
		layout: jsonb("layout").notNull(),
		access: varchar("access", { length: 16 }).notNull().default("restricted"),
		createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [index("dashboards_account_idx").on(table.accountId)],
);

export const dashboardShares = pgTable(
	"dashboard_shares",
	{
		dashboardId: uuid("dashboard_id")
			.notNull()
			.references(() => dashboards.id, { onDelete: "cascade" }),
		principalType: varchar("principal_type", { length: 16 }).notNull(),
		principalId: uuid("principal_id").notNull(),
	},
	(table) => [
		primaryKey({
			columns: [table.dashboardId, table.principalType, table.principalId],
		}),
	],
);

export const onboardingTasks = pgTable(
	"onboarding_tasks",
	{
		accountId: uuid("account_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		taskKey: varchar("task_key", { length: 64 }).notNull(),
		completedAt: timestamp("completed_at", { withTimezone: true }),
	},
	(table) => [primaryKey({ columns: [table.accountId, table.taskKey] })],
);

/* -------------------------------------------------------------------------- */
/*  WHOLESALE CRM                                                              */
/* -------------------------------------------------------------------------- */

export const wholesaleCustomers = pgTable(
	"wholesale_customers",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),
		externalId: varchar("external_id", { length: 320 }).notNull(),
		shopifyCustomerId: varchar("shopify_customer_id", { length: 64 }),
		email: varchar("email", { length: 320 }).notNull().default(""),
		name: varchar("name", { length: 255 }).notNull().default(""),
		company: varchar("company", { length: 255 }).notNull().default(""),
		tags: text("tags").notNull().default(""),
		orders: integer("orders").notNull().default(0),
		orderIds: jsonb("order_ids").$type<string[]>().notNull().default([]),
		spent: numeric("spent", { precision: 12, scale: 2 }).notNull().default("0"),
		stage: varchar("stage", { length: 64 }).notNull().default("Outreach sent"),
		waitingOn: varchar("waiting_on", { length: 16 }).notNull().default("them"),
		owner: varchar("owner", { length: 255 }).notNull().default(""),
		city: varchar("city", { length: 64 }).notNull().default("Other"),
		area: varchar("area", { length: 255 }).notNull().default(""),
		address: text("address").notNull().default(""),
		lat: numeric("lat", { precision: 10, scale: 6 }),
		lng: numeric("lng", { precision: 10, scale: 6 }),
		approx: boolean("approx").notNull().default(true),
		nextStep: text("next_step").notNull().default(""),
		notes: text("notes").notNull().default(""),
		lastTouch: varchar("last_touch", { length: 16 }).notNull().default(""),
		firstContact: varchar("first_contact", { length: 16 }).notNull().default(""),
		source: varchar("source", { length: 64 }).notNull().default(""),
		orderedAt: varchar("ordered_at", { length: 16 }).notNull().default(""),
		thread: text("thread").notNull().default(""),
		log: jsonb("log").$type<unknown[]>().notNull().default([]),
		verified: boolean("verified"),
		wholesale: boolean("wholesale"),
		wholesaleManual: boolean("wholesale_manual").notNull().default(false),
		wholesaleWhy: text("wholesale_why").notNull().default(""),
		updatedBy: varchar("updated_by", { length: 255 }).notNull().default(""),
		createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex("wholesale_customers_workspace_external_idx").on(
			table.workspaceId,
			table.externalId,
		),
		index("wholesale_customers_workspace_email_idx").on(
			table.workspaceId,
			table.email,
		),
	],
);

export const wholesaleShipments = pgTable("wholesale_shipments", {
	id: uuid("id").defaultRandom().primaryKey(),
	workspaceId: tenantWorkspaceId(),
	fromPlace: jsonb("from_place").$type<Record<string, unknown> | null>(),
	toPlace: jsonb("to_place").$type<Record<string, unknown> | null>(),
	carrier: varchar("carrier", { length: 255 }).notNull().default(""),
	mode: varchar("mode", { length: 64 }).notNull().default("LTL"),
	ref: varchar("ref", { length: 128 }).notNull().default(""),
	pallets: varchar("pallets", { length: 32 }).notNull().default(""),
	contents: text("contents").notNull().default(""),
	pickupAt: timestamp("pickup_at", { withTimezone: true }),
	etaAt: timestamp("eta_at", { withTimezone: true }),
	deliveredAt: timestamp("delivered_at", { withTimezone: true }),
	status: varchar("status", { length: 64 }).notNull().default("Booked"),
	trackUrl: text("track_url").notNull().default(""),
	notes: text("notes").notNull().default(""),
	checkins: jsonb("checkins").$type<unknown[]>().notNull().default([]),
	updatedBy: varchar("updated_by", { length: 255 }).notNull().default(""),
	createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const wholesaleSites = pgTable("wholesale_sites", {
	id: uuid("id").defaultRandom().primaryKey(),
	workspaceId: tenantWorkspaceId(),
	name: varchar("name", { length: 255 }).notNull(),
	short: varchar("short", { length: 64 }).notNull().default(""),
	kind: varchar("kind", { length: 64 }).notNull().default("Warehouse"),
	contact: varchar("contact", { length: 255 }).notNull().default(""),
	address: text("address").notNull().default(""),
	lat: numeric("lat", { precision: 10, scale: 6 }),
	lng: numeric("lng", { precision: 10, scale: 6 }),
	approx: boolean("approx").notNull().default(false),
	updatedBy: varchar("updated_by", { length: 255 }).notNull().default(""),
	createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const wholesaleSyncState = pgTable("wholesale_sync_state", {
	workspaceId: uuid("workspace_id")
		.primaryKey()
		.references(() => workspaces.id, { onDelete: "cascade" }),
	lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
	lastError: text("last_error"),
	status: varchar("status", { length: 32 }).notNull().default("idle"),
	updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const wholesaleWebhookReceipts = pgTable(
	"wholesale_webhook_receipts",
	{
		id: varchar("id", { length: 128 }).primaryKey(),
		workspaceId: uuid("workspace_id")
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		topic: varchar("topic", { length: 64 }).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	},
);

/* -------------------------------------------------------------------------- */
/*  STORE OPERATIONS PLANNER                                                   */
/* -------------------------------------------------------------------------- */

export const opsConfig = pgTable("ops_config", {
	workspaceId: uuid("workspace_id")
		.primaryKey()
		.references(() => workspaces.id, { onDelete: "cascade" }),
	data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
	updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const opsPlan = pgTable("ops_plan", {
	workspaceId: uuid("workspace_id")
		.primaryKey()
		.references(() => workspaces.id, { onDelete: "cascade" }),
	data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
	updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const opsSuppliers = pgTable(
	"ops_suppliers",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),
		externalId: varchar("external_id", { length: 128 }).notNull(),
		data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
		updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex("ops_suppliers_workspace_external_idx").on(
			table.workspaceId,
			table.externalId,
		),
	],
);

export const opsIngredients = pgTable(
	"ops_ingredients",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),
		externalId: varchar("external_id", { length: 128 }).notNull(),
		data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
		updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex("ops_ingredients_workspace_external_idx").on(
			table.workspaceId,
			table.externalId,
		),
	],
);

export const opsFlavors = pgTable(
	"ops_flavors",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),
		externalId: varchar("external_id", { length: 128 }).notNull(),
		data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
		updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex("ops_flavors_workspace_external_idx").on(
			table.workspaceId,
			table.externalId,
		),
	],
);

export const opsPos = pgTable(
	"ops_pos",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),
		externalId: varchar("external_id", { length: 128 }).notNull(),
		data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
		updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex("ops_pos_workspace_external_idx").on(
			table.workspaceId,
			table.externalId,
		),
	],
);

export const opsLedger = pgTable(
	"ops_ledger",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),
		externalId: varchar("external_id", { length: 128 }).notNull(),
		data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
		updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex("ops_ledger_workspace_external_idx").on(
			table.workspaceId,
			table.externalId,
		),
	],
);

export const opsSyncState = pgTable("ops_sync_state", {
	workspaceId: uuid("workspace_id")
		.primaryKey()
		.references(() => workspaces.id, { onDelete: "cascade" }),
	lastImportedAt: timestamp("last_imported_at", { withTimezone: true }),
	updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* -------------------------------------------------------------------------- */
/*  INFERRED TYPES                                                            */
/* -------------------------------------------------------------------------- */

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type Ticket = typeof tickets.$inferSelect;
export type NewTicket = typeof tickets.$inferInsert;

export type Email = typeof emails.$inferSelect;
export type NewEmail = typeof emails.$inferInsert;

export type OrderUpdate = typeof orderUpdates.$inferSelect;
export type NewOrderUpdate = typeof orderUpdates.$inferInsert;

export type Attachment = typeof attachments.$inferSelect;
export type NewAttachment = typeof attachments.$inferInsert;

export type Action = typeof actions.$inferSelect;
export type NewAction = typeof actions.$inferInsert;

export type AgentGuidance = typeof agentGuidance.$inferSelect;
export type NewAgentGuidance = typeof agentGuidance.$inferInsert;

export type Memo = typeof memos.$inferSelect;
export type NewMemo = typeof memos.$inferInsert;

export type CustomerContext = typeof customerContexts.$inferSelect;
export type NewCustomerContext = typeof customerContexts.$inferInsert;

export type CustomerContextEmail = typeof customerContextEmails.$inferSelect;
export type NewCustomerContextEmail = typeof customerContextEmails.$inferInsert;

export type Reply = typeof replies.$inferSelect;
export type NewReply = typeof replies.$inferInsert;

export type AuditLog = typeof auditLog.$inferSelect;
export type NewAuditLog = typeof auditLog.$inferInsert;
