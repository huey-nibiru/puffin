CREATE TYPE "public"."action_status" AS ENUM('pending_approval', 'approved', 'rejected', 'executing', 'executed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."action_type" AS ENUM('issue_refund', 'issue_replacement', 'resend_item', 'apply_discount_code', 'fix_discount_code', 'send_tracking_info', 'send_info_reply', 'escalate_to_human', 'no_action_needed', 'other');--> statement-breakpoint
CREATE TYPE "public"."actor_type" AS ENUM('user', 'agent', 'system');--> statement-breakpoint
CREATE TYPE "public"."email_classification_status" AS ENUM('unclassified', 'processing', 'ignored', 'needs_review', 'linked_to_ticket');--> statement-breakpoint
CREATE TYPE "public"."email_ignore_reason" AS ENUM('order_confirmation', 'marketing', 'spam', 'vendor', 'out_of_office', 'duplicate', 'other');--> statement-breakpoint
CREATE TYPE "public"."reply_status" AS ENUM('draft', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."shopify_financial_status" AS ENUM('pending', 'authorized', 'partially_paid', 'paid', 'partially_refunded', 'refunded', 'voided');--> statement-breakpoint
CREATE TYPE "public"."shopify_fulfillment_status" AS ENUM('fulfilled', 'partially_fulfilled', 'unfulfilled', 'restocked', 'scheduled', 'on_hold', 'request_declined');--> statement-breakpoint
CREATE TYPE "public"."ticket_category" AS ENUM('damaged_item', 'refund_request', 'wismo', 'missing_item', 'discount_code_issue', 'subscription_issue', 'general_inquiry', 'other');--> statement-breakpoint
CREATE TYPE "public"."ticket_priority" AS ENUM('low', 'normal', 'high', 'urgent');--> statement-breakpoint
CREATE TYPE "public"."ticket_status" AS ENUM('analyzing', 'awaiting_approval', 'approved', 'rejected', 'resolved', 'closed');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('admin', 'agent');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('invited', 'active', 'revoked');--> statement-breakpoint
CREATE TABLE "actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"type" "action_type" NOT NULL,
	"status" "action_status" DEFAULT 'pending_approval' NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ai_reasoning" text,
	"ai_confidence" numeric(4, 3),
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"review_notes" text,
	"executed_at" timestamp with time zone,
	"execution_result" jsonb,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" varchar(64) NOT NULL,
	"entity_id" uuid NOT NULL,
	"event" varchar(128) NOT NULL,
	"actor_type" "actor_type" NOT NULL,
	"actor_id" uuid,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gmail_message_id" varchar(255) NOT NULL,
	"gmail_thread_id" varchar(255) NOT NULL,
	"from_email" varchar(320) NOT NULL,
	"from_name" varchar(255),
	"to_email" varchar(320),
	"subject" text,
	"body_text" text,
	"body_html" text,
	"received_at" timestamp with time zone NOT NULL,
	"classification_status" "email_classification_status" DEFAULT 'unclassified' NOT NULL,
	"ignore_reason" "email_ignore_reason",
	"ai_classification_reasoning" text,
	"ai_classification_confidence" numeric(4, 3),
	"candidate_order_id" uuid,
	"order_match_confidence" numeric(4, 3),
	"ticket_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shopify_order_id" varchar(64) NOT NULL,
	"order_name" varchar(32) NOT NULL,
	"email" varchar(320) NOT NULL,
	"phone" varchar(64),
	"financial_status" "shopify_financial_status",
	"fulfillment_status" "shopify_fulfillment_status",
	"currency" varchar(8) DEFAULT 'USD' NOT NULL,
	"subtotal" numeric(10, 2),
	"shipping" numeric(10, 2),
	"taxes" numeric(10, 2),
	"total" numeric(10, 2),
	"refunded_amount" numeric(10, 2),
	"outstanding_balance" numeric(10, 2),
	"discount_code" varchar(255),
	"discount_amount" numeric(10, 2),
	"shipping_method" varchar(255),
	"line_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"billing_address" jsonb,
	"shipping_address" jsonb,
	"tags" text,
	"risk_level" varchar(32),
	"note" text,
	"note_attributes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"accepts_marketing" boolean,
	"source" varchar(64),
	"payment_method" varchar(255),
	"payment_reference" varchar(255),
	"payment_references" text,
	"payment_id" varchar(255),
	"payment_terms_name" varchar(255),
	"next_payment_due_at" timestamp with time zone,
	"tax_lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"duties" numeric(10, 2),
	"receipt_number" varchar(64),
	"employee" varchar(255),
	"location" varchar(255),
	"device_id" varchar(64),
	"shopify_created_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"fulfilled_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"action_id" uuid,
	"status" "reply_status" DEFAULT 'draft' NOT NULL,
	"gmail_message_id" varchar(255),
	"from_email" varchar(320) NOT NULL,
	"to_email" varchar(320) NOT NULL,
	"subject" text,
	"body_text" text,
	"body_html" text,
	"drafted_by" "actor_type" DEFAULT 'agent' NOT NULL,
	"approved_by" uuid,
	"sent_at" timestamp with time zone,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gmail_thread_id" varchar(255) NOT NULL,
	"customer_email" varchar(320) NOT NULL,
	"customer_name" varchar(255),
	"subject" text,
	"category" "ticket_category",
	"status" "ticket_status" DEFAULT 'analyzing' NOT NULL,
	"priority" "ticket_priority" DEFAULT 'normal' NOT NULL,
	"order_id" uuid,
	"order_match_confidence" numeric(4, 3),
	"ai_summary" text,
	"ai_category_confidence" numeric(4, 3),
	"assigned_to" uuid,
	"opened_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(320) NOT NULL,
	"name" varchar(255),
	"google_id" varchar(255),
	"avatar_url" text,
	"role" "user_role" DEFAULT 'agent' NOT NULL,
	"status" "user_status" DEFAULT 'invited' NOT NULL,
	"invited_by" uuid,
	"invited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_at" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_candidate_order_id_orders_cache_id_fk" FOREIGN KEY ("candidate_order_id") REFERENCES "public"."orders_cache"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replies" ADD CONSTRAINT "replies_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replies" ADD CONSTRAINT "replies_action_id_actions_id_fk" FOREIGN KEY ("action_id") REFERENCES "public"."actions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replies" ADD CONSTRAINT "replies_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_order_id_orders_cache_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders_cache"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "actions_ticket_id_idx" ON "actions" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "actions_status_idx" ON "actions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_log_actor_id_idx" ON "audit_log" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "audit_log_created_at_idx" ON "audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "emails_gmail_message_id_idx" ON "emails" USING btree ("gmail_message_id");--> statement-breakpoint
CREATE INDEX "emails_gmail_thread_id_idx" ON "emails" USING btree ("gmail_thread_id");--> statement-breakpoint
CREATE INDEX "emails_classification_status_idx" ON "emails" USING btree ("classification_status");--> statement-breakpoint
CREATE INDEX "emails_ticket_id_idx" ON "emails" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "emails_from_email_idx" ON "emails" USING btree ("from_email");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_cache_shopify_order_id_idx" ON "orders_cache" USING btree ("shopify_order_id");--> statement-breakpoint
CREATE INDEX "orders_cache_email_idx" ON "orders_cache" USING btree ("email");--> statement-breakpoint
CREATE INDEX "orders_cache_order_name_idx" ON "orders_cache" USING btree ("order_name");--> statement-breakpoint
CREATE UNIQUE INDEX "replies_gmail_message_id_idx" ON "replies" USING btree ("gmail_message_id");--> statement-breakpoint
CREATE INDEX "replies_ticket_id_idx" ON "replies" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "replies_action_id_idx" ON "replies" USING btree ("action_id");--> statement-breakpoint
CREATE INDEX "tickets_status_idx" ON "tickets" USING btree ("status");--> statement-breakpoint
CREATE INDEX "tickets_customer_email_idx" ON "tickets" USING btree ("customer_email");--> statement-breakpoint
CREATE INDEX "tickets_gmail_thread_id_idx" ON "tickets" USING btree ("gmail_thread_id");--> statement-breakpoint
CREATE INDEX "tickets_assigned_to_idx" ON "tickets" USING btree ("assigned_to");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");