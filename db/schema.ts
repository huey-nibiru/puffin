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
import type { BriefingItem } from "@/lib/briefing/types";

/* -------------------------------------------------------------------------- */
/*  ENUMS                                                                      */
/* -------------------------------------------------------------------------- */

// Communication channels that tickets can originate from
export const channelTypeEnum = pgEnum("channel_type", [
	"email",
	"livechat",
	"whatsapp",
	"instagram",
	"facebook",
]);

// Who's allowed to sign in and what they can do once they're in.
// "admin" can invite/approve other users. "agent" can only approve/reject
// AI-proposed actions on tickets.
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
	"refund_to_store_credit",
	"issue_replacement",
	"reship_order",
	"cancel_order",
	"change_shipping_address",
	"modify_order_items",
	"hold_fulfillment",
	"release_fulfillment_hold",
	"create_draft_order",
	"tag_order",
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

	// Detected language for email content
	detectedLanguage: varchar("detected_language", { length: 10 }),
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
/*  CHANNEL_CONFIGS  (channel connection settings)                            */
/* -------------------------------------------------------------------------- */

export const channelConfigs = pgTable(
	"channel_configs",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),
		channel: channelTypeEnum("channel").notNull(),
		enabled: boolean("enabled").notNull().default(false),
		// Channel-specific configuration as JSON
		// WhatsApp: { provider, accountSid, phoneNumber, webhookToken }
		// Instagram: { pageId, pageAccessToken }
		// Facebook: { pageId, pageAccessToken }
		// LiveChat: { widgetToken, allowedDomains }
		config: jsonb("config").notNull().default({}),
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
		uniqueIndex("channel_configs_workspace_channel_idx").on(
			table.workspaceId,
			table.channel,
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

		// Which channel this ticket originated from
		channel: channelTypeEnum("channel").notNull().default("email"),

		// Convenience pointer to the Gmail thread this ticket originated from.
		// Not a dedup key — that lives on emails.gmailMessageId — but lets you
		// jump straight to "everything in this thread" without a join.
		// Null for non-email channels.
		gmailThreadId: varchar("gmail_thread_id", { length: 255 }),

		// External thread/conversation ID for non-email channels
		// (e.g., WhatsApp conversation ID, Instagram thread ID)
		externalThreadId: varchar("external_thread_id", { length: 255 }),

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
	aiCategoryConfidence: numeric("ai_category_confidence", {
		precision: 4,
		scale: 3,
	}),

	// Language detected from the customer's email
	detectedLanguage: varchar("detected_language", { length: 10 }),

	// Auto-assigned labels based on ticket classification and context
	labels: text("labels").array().notNull().default(sql`'{}'`),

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
		index("tickets_labels_idx").on(sql`${table.labels}`),
		index("tickets_channel_idx").on(table.channel),
		index("tickets_external_thread_id_idx").on(table.externalThreadId),
	],
);

/* -------------------------------------------------------------------------- */
/*  MESSAGES  (unified inbound messages from all channels)                    */
/* -------------------------------------------------------------------------- */

export const messages = pgTable(
	"messages",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

		channel: channelTypeEnum("channel").notNull(),
		
		// Channel-specific external ID for deduplication
		externalId: varchar("external_id", { length: 255 }).notNull(),
		externalThreadId: varchar("external_thread_id", { length: 255 }).notNull(),

		fromIdentifier: varchar("from_identifier", { length: 320 }).notNull(),
		fromName: varchar("from_name", { length: 255 }),
		toIdentifier: varchar("to_identifier", { length: 320 }),
		
		bodyText: text("body_text"),
		bodyHtml: text("body_html"),
		
		// Channel-specific metadata (e.g., WhatsApp message type, Instagram story reply)
		metadata: jsonb("metadata"),

		receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),

		// Same triage flow as emails
		classificationStatus: emailClassificationStatusEnum("classification_status")
			.notNull()
			.default("unclassified"),
		ignoreReason: emailIgnoreReasonEnum("ignore_reason"),
		queueStatus: ticketStatusEnum("queue_status"),

		aiClassificationReasoning: text("ai_classification_reasoning"),
		aiClassificationConfidence: numeric("ai_classification_confidence", {
			precision: 4,
			scale: 3,
		}),

		detectedLanguage: varchar("detected_language", { length: 10 }),

		candidateOrderId: varchar("candidate_order_id", { length: 64 }),
		orderMatchConfidence: numeric("order_match_confidence", {
			precision: 4,
			scale: 3,
		}),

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
		uniqueIndex("messages_channel_external_id_idx").on(
			table.channel,
			table.externalId,
		),
		index("messages_workspace_classification_idx").on(
			table.workspaceId,
			table.classificationStatus,
		),
		index("messages_external_thread_id_idx").on(table.externalThreadId),
		index("messages_ticket_id_idx").on(table.ticketId),
		index("messages_channel_idx").on(table.channel),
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

		// Language detected from email content
		detectedLanguage: varchar("detected_language", { length: 10 }),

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
/*  OPS_BRIEFINGS  (append-only versions of the "what's going on" memo.       */
/*  Drafts read the latest row. Agents edit by writing the next version.)    */
/* -------------------------------------------------------------------------- */

export const opsBriefings = pgTable(
	"ops_briefings",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),
		items: jsonb("items").$type<BriefingItem[]>().notNull(),
		createdBy: uuid("created_by").references(() => users.id, {
			onDelete: "set null",
		}),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [index("ops_briefings_created_at_idx").on(table.createdAt)],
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

		// Which channel this reply should be sent on
		channel: channelTypeEnum("channel").notNull().default("email"),

		gmailThreadId: varchar("gmail_thread_id", { length: 255 }),
		
		// External thread ID for non-email channels
		externalThreadId: varchar("external_thread_id", { length: 255 }),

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

	// Translation: when the customer's language differs from the agent's
	translatedBodyText: text("translated_body_text"),
	targetLanguage: varchar("target_language", { length: 10 }),

		// Briefing version this draft was written from. Null for classifier
		// drafts and for template replies.
		briefingId: uuid("briefing_id").references(() => opsBriefings.id, {
			onDelete: "set null",
		}),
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

export const opsBriefingsRelations = relations(opsBriefings, ({ one }) => ({
	author: one(users, {
		fields: [opsBriefings.createdBy],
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
	briefing: one(opsBriefings, {
		fields: [replies.briefingId],
		references: [opsBriefings.id],
	}),
}));

export const auditLogRelations = relations(auditLog, ({ one }) => ({
	actor: one(users, {
		fields: [auditLog.actorId],
		references: [users.id],
	}),
}));

/* -------------------------------------------------------------------------- */
/*  MACROS  (saved reply templates with variables)                            */
/* -------------------------------------------------------------------------- */

export const macros = pgTable(
	"macros",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

		name: varchar("name", { length: 255 }).notNull(),
		body: text("body").notNull(),
		tags: text("tags").array().notNull().default(sql`'{}'`),

		// Optional action to stage when this macro is applied
		stagedActionType: actionTypeEnum("staged_action_type"),
		stagedActionPayload: jsonb("staged_action_payload"),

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
	(table) => [index("macros_workspace_id_idx").on(table.workspaceId)],
);

/* -------------------------------------------------------------------------- */
/*  AUTOMATION RULES  (rules engine for helpdesk automations)                 */
/* -------------------------------------------------------------------------- */

export const ruleConditionTypeEnum = pgEnum("rule_condition_type", [
	"message_contains",
	"message_matches_regex",
	"label_is",
	"label_is_not",
	"channel_is",
	"customer_email_is",
	"customer_email_contains",
	"customer_email_matches_regex",
	"priority_is",
	"status_is",
	"assigned_to",
	"order_total_greater_than",
	"order_total_less_than",
]);

export const ruleActionTypeEnum = pgEnum("rule_action_type", [
	"add_label",
	"remove_label",
	"set_priority",
	"set_status",
	"assign_to",
	"escalate_to_human",
	"send_notification",
]);

export const automationRules = pgTable(
	"automation_rules",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

		name: varchar("name", { length: 255 }).notNull(),
		description: text("description"),
		enabled: boolean("enabled").notNull().default(true),

		// When to trigger: "ticket_created", "ticket_updated", "message_received"
		triggerEvent: varchar("trigger_event", { length: 64 }).notNull(),

		// Match ALL or ANY conditions
		conditionMode: varchar("condition_mode", { length: 16 })
			.notNull()
			.default("all"),

		// Array of condition objects: { type, value, operator }
		conditions: jsonb("conditions").notNull().default(sql`'[]'`),

		// Array of action objects: { type, value }
		actions: jsonb("actions").notNull().default(sql`'[]'`),

		// Execution order (lower = earlier)
		priority: integer("priority").notNull().default(100),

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
		index("automation_rules_workspace_enabled_idx").on(
			table.workspaceId,
			table.enabled,
		),
		index("automation_rules_trigger_event_idx").on(table.triggerEvent),
	],
);

/* -------------------------------------------------------------------------- */
/*  ASSIGNMENT RULES  (auto-assign logic)                                     */
/* -------------------------------------------------------------------------- */

export const assignmentRules = pgTable(
	"assignment_rules",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

		name: varchar("name", { length: 255 }).notNull(),
		enabled: boolean("enabled").notNull().default(true),

		// Assignment strategy: "round_robin", "least_busy", "label_based", "manual_only"
		strategy: varchar("strategy", { length: 64 }).notNull(),

		// For label-based: { label: userId } mapping
		// For round robin: list of user IDs to rotate through
		config: jsonb("config").notNull().default(sql`'{}'`),

		// Execution order (lower = earlier)
		priority: integer("priority").notNull().default(100),

		// Track last assigned user for round-robin
		lastAssignedTo: uuid("last_assigned_to").references(() => users.id, {
			onDelete: "set null",
		}),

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
		index("assignment_rules_workspace_enabled_idx").on(
			table.workspaceId,
			table.enabled,
		),
	],
);

/* -------------------------------------------------------------------------- */
/*  PORTAL_SESSIONS  (magic link authentication for customer portal)         */
/* -------------------------------------------------------------------------- */

export const portalSessions = pgTable(
	"portal_sessions",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

		// Email + order number for lookup
		customerEmail: varchar("customer_email", { length: 320 }).notNull(),
		orderNumber: varchar("order_number", { length: 64 }).notNull(),
		orderId: varchar("order_id", { length: 64 }),

		// Magic link token (UUID)
		token: uuid("token").defaultRandom().notNull(),
		
		// Session expiration
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		
		// Track usage
		usedAt: timestamp("used_at", { withTimezone: true }),
		lastAccessAt: timestamp("last_access_at", { withTimezone: true }),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("portal_sessions_token_idx").on(table.token),
		index("portal_sessions_email_idx").on(table.customerEmail),
		index("portal_sessions_expires_at_idx").on(table.expiresAt),
	],
);

/* -------------------------------------------------------------------------- */
/*  RETURNS  (customer return requests and agent processing)                  */
/* -------------------------------------------------------------------------- */

export const returnStatusEnum = pgEnum("return_status", [
	"pending",        // Customer submitted, awaiting agent review
	"approved",       // Agent approved, awaiting items
	"rejected",       // Agent rejected the return
	"received",       // Items received back
	"refunded",       // Refund issued
	"cancelled",      // Customer or agent cancelled
]);

export const returnReasonEnum = pgEnum("return_reason", [
	"wrong_item",
	"defective",
	"not_as_described",
	"changed_mind",
	"size_fit",
	"other",
]);

export const returns = pgTable(
	"returns",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

		returnNumber: varchar("return_number", { length: 64 }).notNull(),

		// Customer and order info
		customerEmail: varchar("customer_email", { length: 320 }).notNull(),
		customerName: varchar("customer_name", { length: 255 }),
		orderId: varchar("order_id", { length: 64 }).notNull(),
		orderName: varchar("order_name", { length: 64 }),

		status: returnStatusEnum("status").notNull().default("pending"),
		reason: returnReasonEnum("reason").notNull(),
		reasonNote: text("reason_note"),

		// Total refund amount (calculated from items)
		refundAmount: numeric("refund_amount", { precision: 10, scale: 2 }),

		// Portal session that created this return
		portalSessionId: uuid("portal_session_id").references(() => portalSessions.id, {
			onDelete: "set null",
		}),

		// Linked ticket if agent needs more info
		ticketId: uuid("ticket_id").references(() => tickets.id, {
			onDelete: "set null",
		}),

		// Agent review
		reviewedBy: uuid("reviewed_by").references(() => users.id, {
			onDelete: "set null",
		}),
		reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
		reviewNotes: text("review_notes"),

		// Refund action if approved
		refundActionId: uuid("refund_action_id").references(() => actions.id, {
			onDelete: "set null",
		}),

		// Tracking info for return shipment
		returnTrackingNumber: varchar("return_tracking_number", { length: 255 }),
		returnCarrier: varchar("return_carrier", { length: 100 }),

		approvedAt: timestamp("approved_at", { withTimezone: true }),
		receivedAt: timestamp("received_at", { withTimezone: true }),
		refundedAt: timestamp("refunded_at", { withTimezone: true }),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("returns_return_number_idx").on(table.returnNumber),
		index("returns_workspace_status_idx").on(table.workspaceId, table.status),
		index("returns_customer_email_idx").on(table.customerEmail),
		index("returns_order_id_idx").on(table.orderId),
		index("returns_status_idx").on(table.status),
	],
);

/* -------------------------------------------------------------------------- */
/*  RETURN_ITEMS  (line items being returned)                                 */
/* -------------------------------------------------------------------------- */

export const returnItems = pgTable(
	"return_items",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		workspaceId: tenantWorkspaceId(),

		returnId: uuid("return_id")
			.notNull()
			.references(() => returns.id, { onDelete: "cascade" }),

		// Shopify line item info
		lineItemId: varchar("line_item_id", { length: 255 }),
		variantId: varchar("variant_id", { length: 255 }),
		productTitle: varchar("product_title", { length: 500 }),
		variantTitle: varchar("variant_title", { length: 500 }),
		quantity: integer("quantity").notNull(),
		price: numeric("price", { precision: 10, scale: 2 }).notNull(),

		// Item-specific notes
		notes: text("notes"),

		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		index("return_items_return_id_idx").on(table.returnId),
	],
);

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

export type OpsBriefing = typeof opsBriefings.$inferSelect;
export type NewOpsBriefing = typeof opsBriefings.$inferInsert;

export type Reply = typeof replies.$inferSelect;
export type NewReply = typeof replies.$inferInsert;

export type AuditLog = typeof auditLog.$inferSelect;
export type NewAuditLog = typeof auditLog.$inferInsert;

export type Macro = typeof macros.$inferSelect;
export type NewMacro = typeof macros.$inferInsert;

export type AutomationRule = typeof automationRules.$inferSelect;
export type NewAutomationRule = typeof automationRules.$inferInsert;

export type AssignmentRule = typeof assignmentRules.$inferSelect;
export type NewAssignmentRule = typeof assignmentRules.$inferInsert;

export type ChannelConfig = typeof channelConfigs.$inferSelect;
export type NewChannelConfig = typeof channelConfigs.$inferInsert;

export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;

export type PortalSession = typeof portalSessions.$inferSelect;
export type NewPortalSession = typeof portalSessions.$inferInsert;

export type Return = typeof returns.$inferSelect;
export type NewReturn = typeof returns.$inferInsert;

export type ReturnItem = typeof returnItems.$inferSelect;
export type NewReturnItem = typeof returnItems.$inferInsert;

/* -------------------------------------------------------------------------- */
/*  RELATIONS (Phase 6)                                                        */
/* -------------------------------------------------------------------------- */

export const returnsRelations = relations(returns, ({ one, many }) => ({
	ticket: one(tickets, {
		fields: [returns.ticketId],
		references: [tickets.id],
	}),
	reviewer: one(users, {
		fields: [returns.reviewedBy],
		references: [users.id],
	}),
	refundAction: one(actions, {
		fields: [returns.refundActionId],
		references: [actions.id],
	}),
	portalSession: one(portalSessions, {
		fields: [returns.portalSessionId],
		references: [portalSessions.id],
	}),
	items: many(returnItems),
}));

export const returnItemsRelations = relations(returnItems, ({ one }) => ({
	return: one(returns, {
		fields: [returnItems.returnId],
		references: [returns.id],
	}),
}));
