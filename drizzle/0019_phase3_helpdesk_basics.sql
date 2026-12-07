-- Phase 3: Helpdesk Basics (Macros, Automations, Assignment Rules)

-- Enums for automation rules
CREATE TYPE "rule_condition_type" AS ENUM (
	'message_contains',
	'message_matches_regex',
	'label_is',
	'label_is_not',
	'channel_is',
	'customer_email_is',
	'customer_email_contains',
	'customer_email_matches_regex',
	'priority_is',
	'status_is',
	'assigned_to',
	'order_total_greater_than',
	'order_total_less_than'
);

CREATE TYPE "rule_action_type" AS ENUM (
	'add_label',
	'remove_label',
	'set_priority',
	'set_status',
	'assign_to',
	'escalate_to_human',
	'send_notification'
);

-- Macros table (saved reply templates)
CREATE TABLE "macros" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
	"name" varchar(255) NOT NULL,
	"body" text NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"staged_action_type" "action_type",
	"staged_action_payload" jsonb,
	"created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX "macros_workspace_id_idx" ON "macros" ("workspace_id");

-- Automation rules table (rules engine)
CREATE TABLE "automation_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
	"name" varchar(255) NOT NULL,
	"description" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"trigger_event" varchar(64) NOT NULL,
	"condition_mode" varchar(16) DEFAULT 'all' NOT NULL,
	"conditions" jsonb DEFAULT '[]' NOT NULL,
	"actions" jsonb DEFAULT '[]' NOT NULL,
	"priority" integer DEFAULT 100 NOT NULL,
	"created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX "automation_rules_workspace_enabled_idx" ON "automation_rules" ("workspace_id", "enabled");
CREATE INDEX "automation_rules_trigger_event_idx" ON "automation_rules" ("trigger_event");

-- Assignment rules table (auto-assign logic)
CREATE TABLE "assignment_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
	"name" varchar(255) NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"strategy" varchar(64) NOT NULL,
	"config" jsonb DEFAULT '{}' NOT NULL,
	"priority" integer DEFAULT 100 NOT NULL,
	"last_assigned_to" uuid REFERENCES "users"("id") ON DELETE SET NULL,
	"created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX "assignment_rules_workspace_enabled_idx" ON "assignment_rules" ("workspace_id", "enabled");
