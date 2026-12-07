-- Phase 4: New channels support

-- Add channel_type enum
CREATE TYPE "public"."channel_type" AS ENUM('email', 'livechat', 'whatsapp', 'instagram', 'facebook');

-- Add channel columns to tickets
ALTER TABLE "tickets" ADD COLUMN "channel" "channel_type" DEFAULT 'email' NOT NULL;
ALTER TABLE "tickets" ADD COLUMN "external_thread_id" varchar(255);
ALTER TABLE "tickets" ALTER COLUMN "gmail_thread_id" DROP NOT NULL;

-- Add indexes for new ticket columns
CREATE INDEX "tickets_channel_idx" ON "tickets" USING btree ("channel");
CREATE INDEX "tickets_external_thread_id_idx" ON "tickets" USING btree ("external_thread_id");

-- Create channel_configs table
CREATE TABLE "channel_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"channel" "channel_type" NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "channel_configs" ADD CONSTRAINT "channel_configs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "channel_configs" ADD CONSTRAINT "channel_configs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

CREATE UNIQUE INDEX "channel_configs_workspace_channel_idx" ON "channel_configs" USING btree ("workspace_id", "channel");

-- Create messages table (unified messages from all channels)
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"channel" "channel_type" NOT NULL,
	"external_id" varchar(255) NOT NULL,
	"external_thread_id" varchar(255) NOT NULL,
	"from_identifier" varchar(320) NOT NULL,
	"from_name" varchar(255),
	"to_identifier" varchar(320),
	"body_text" text,
	"body_html" text,
	"metadata" jsonb,
	"received_at" timestamp with time zone NOT NULL,
	"classification_status" "email_classification_status" DEFAULT 'unclassified' NOT NULL,
	"ignore_reason" "email_ignore_reason",
	"queue_status" "ticket_status",
	"ai_classification_reasoning" text,
	"ai_classification_confidence" numeric(4, 3),
	"detected_language" varchar(10),
	"candidate_order_id" varchar(64),
	"order_match_confidence" numeric(4, 3),
	"ticket_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "messages" ADD CONSTRAINT "messages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "messages" ADD CONSTRAINT "messages_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE set null ON UPDATE no action;

CREATE UNIQUE INDEX "messages_channel_external_id_idx" ON "messages" USING btree ("channel", "external_id");
CREATE INDEX "messages_workspace_classification_idx" ON "messages" USING btree ("workspace_id", "classification_status");
CREATE INDEX "messages_external_thread_id_idx" ON "messages" USING btree ("external_thread_id");
CREATE INDEX "messages_ticket_id_idx" ON "messages" USING btree ("ticket_id");
CREATE INDEX "messages_channel_idx" ON "messages" USING btree ("channel");

-- Add channel support to replies
ALTER TABLE "replies" ADD COLUMN "channel" "channel_type" DEFAULT 'email' NOT NULL;
ALTER TABLE "replies" ADD COLUMN "external_thread_id" varchar(255);
