-- Phase 6: Customer Portal and Returns

-- Return status enum
CREATE TYPE "return_status" AS ENUM (
  'pending',
  'approved',
  'rejected',
  'received',
  'refunded',
  'cancelled'
);

-- Return reason enum
CREATE TYPE "return_reason" AS ENUM (
  'wrong_item',
  'defective',
  'not_as_described',
  'changed_mind',
  'size_fit',
  'other'
);

-- Portal sessions for magic link authentication
CREATE TABLE IF NOT EXISTS "portal_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE DEFAULT NULLIF(current_setting('app.workspace_id', true), '')::uuid,
  "customer_email" varchar(320) NOT NULL,
  "order_number" varchar(64) NOT NULL,
  "order_id" varchar(64),
  "token" uuid DEFAULT gen_random_uuid() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "last_access_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX "portal_sessions_token_idx" ON "portal_sessions" ("token");
CREATE INDEX "portal_sessions_email_idx" ON "portal_sessions" ("customer_email");
CREATE INDEX "portal_sessions_expires_at_idx" ON "portal_sessions" ("expires_at");

-- Returns table
CREATE TABLE IF NOT EXISTS "returns" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE DEFAULT NULLIF(current_setting('app.workspace_id', true), '')::uuid,
  "return_number" varchar(64) NOT NULL,
  "customer_email" varchar(320) NOT NULL,
  "customer_name" varchar(255),
  "order_id" varchar(64) NOT NULL,
  "order_name" varchar(64),
  "status" return_status DEFAULT 'pending' NOT NULL,
  "reason" return_reason NOT NULL,
  "reason_note" text,
  "refund_amount" numeric(10, 2),
  "portal_session_id" uuid REFERENCES "portal_sessions"("id") ON DELETE SET NULL,
  "ticket_id" uuid REFERENCES "tickets"("id") ON DELETE SET NULL,
  "reviewed_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "reviewed_at" timestamp with time zone,
  "review_notes" text,
  "refund_action_id" uuid REFERENCES "actions"("id") ON DELETE SET NULL,
  "return_tracking_number" varchar(255),
  "return_carrier" varchar(100),
  "approved_at" timestamp with time zone,
  "received_at" timestamp with time zone,
  "refunded_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX "returns_return_number_idx" ON "returns" ("return_number");
CREATE INDEX "returns_workspace_status_idx" ON "returns" ("workspace_id", "status");
CREATE INDEX "returns_customer_email_idx" ON "returns" ("customer_email");
CREATE INDEX "returns_order_id_idx" ON "returns" ("order_id");
CREATE INDEX "returns_status_idx" ON "returns" ("status");

-- Return items table
CREATE TABLE IF NOT EXISTS "return_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE DEFAULT NULLIF(current_setting('app.workspace_id', true), '')::uuid,
  "return_id" uuid NOT NULL REFERENCES "returns"("id") ON DELETE CASCADE,
  "line_item_id" varchar(255),
  "variant_id" varchar(255),
  "product_title" varchar(500),
  "variant_title" varchar(500),
  "quantity" integer NOT NULL,
  "price" numeric(10, 2) NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX "return_items_return_id_idx" ON "return_items" ("return_id");
