CREATE TABLE "wholesale_customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"external_id" varchar(320) NOT NULL,
	"shopify_customer_id" varchar(64),
	"email" varchar(320) DEFAULT '' NOT NULL,
	"name" varchar(255) DEFAULT '' NOT NULL,
	"company" varchar(255) DEFAULT '' NOT NULL,
	"tags" text DEFAULT '' NOT NULL,
	"orders" integer DEFAULT 0 NOT NULL,
	"order_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"spent" numeric(12, 2) DEFAULT '0' NOT NULL,
	"stage" varchar(64) DEFAULT 'Outreach sent' NOT NULL,
	"waiting_on" varchar(16) DEFAULT 'them' NOT NULL,
	"owner" varchar(255) DEFAULT '' NOT NULL,
	"city" varchar(64) DEFAULT 'Other' NOT NULL,
	"area" varchar(255) DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"lat" numeric(10, 6),
	"lng" numeric(10, 6),
	"approx" boolean DEFAULT true NOT NULL,
	"next_step" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"last_touch" varchar(16) DEFAULT '' NOT NULL,
	"first_contact" varchar(16) DEFAULT '' NOT NULL,
	"source" varchar(64) DEFAULT '' NOT NULL,
	"ordered_at" varchar(16) DEFAULT '' NOT NULL,
	"thread" text DEFAULT '' NOT NULL,
	"log" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"verified" boolean,
	"wholesale" boolean,
	"wholesale_manual" boolean DEFAULT false NOT NULL,
	"wholesale_why" text DEFAULT '' NOT NULL,
	"updated_by" varchar(255) DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wholesale_customers" ADD CONSTRAINT "wholesale_customers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "wholesale_customers_workspace_external_idx" ON "wholesale_customers" USING btree ("workspace_id","external_id");
--> statement-breakpoint
CREATE INDEX "wholesale_customers_workspace_email_idx" ON "wholesale_customers" USING btree ("workspace_id","email");
--> statement-breakpoint
CREATE TABLE "wholesale_shipments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"from_place" jsonb,
	"to_place" jsonb,
	"carrier" varchar(255) DEFAULT '' NOT NULL,
	"mode" varchar(64) DEFAULT 'LTL' NOT NULL,
	"ref" varchar(128) DEFAULT '' NOT NULL,
	"pallets" varchar(32) DEFAULT '' NOT NULL,
	"contents" text DEFAULT '' NOT NULL,
	"pickup_at" timestamp with time zone,
	"eta_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"status" varchar(64) DEFAULT 'Booked' NOT NULL,
	"track_url" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"checkins" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_by" varchar(255) DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wholesale_shipments" ADD CONSTRAINT "wholesale_shipments_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "wholesale_sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"short" varchar(64) DEFAULT '' NOT NULL,
	"kind" varchar(64) DEFAULT 'Warehouse' NOT NULL,
	"contact" varchar(255) DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"lat" numeric(10, 6),
	"lng" numeric(10, 6),
	"approx" boolean DEFAULT false NOT NULL,
	"updated_by" varchar(255) DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wholesale_sites" ADD CONSTRAINT "wholesale_sites_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "wholesale_sync_state" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_error" text,
	"status" varchar(32) DEFAULT 'idle' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wholesale_sync_state" ADD CONSTRAINT "wholesale_sync_state_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "wholesale_webhook_receipts" (
	"id" varchar(128) PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"topic" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wholesale_webhook_receipts" ADD CONSTRAINT "wholesale_webhook_receipts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "wholesale_customers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "wholesale_customers" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "wholesale_customers_workspace_isolation" ON "wholesale_customers" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "wholesale_shipments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "wholesale_shipments" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "wholesale_shipments_workspace_isolation" ON "wholesale_shipments" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "wholesale_sites" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "wholesale_sites" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "wholesale_sites_workspace_isolation" ON "wholesale_sites" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "wholesale_sync_state" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "wholesale_sync_state" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "wholesale_sync_state_workspace_isolation" ON "wholesale_sync_state" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
