CREATE TABLE "ops_config" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_config" ADD CONSTRAINT "ops_config_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "ops_plan" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_plan" ADD CONSTRAINT "ops_plan_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "ops_suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"external_id" varchar(128) NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_suppliers" ADD CONSTRAINT "ops_suppliers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "ops_suppliers_workspace_external_idx" ON "ops_suppliers" USING btree ("workspace_id","external_id");
--> statement-breakpoint
CREATE TABLE "ops_ingredients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"external_id" varchar(128) NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_ingredients" ADD CONSTRAINT "ops_ingredients_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "ops_ingredients_workspace_external_idx" ON "ops_ingredients" USING btree ("workspace_id","external_id");
--> statement-breakpoint
CREATE TABLE "ops_flavors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"external_id" varchar(128) NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_flavors" ADD CONSTRAINT "ops_flavors_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "ops_flavors_workspace_external_idx" ON "ops_flavors" USING btree ("workspace_id","external_id");
--> statement-breakpoint
CREATE TABLE "ops_pos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"external_id" varchar(128) NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_pos" ADD CONSTRAINT "ops_pos_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "ops_pos_workspace_external_idx" ON "ops_pos" USING btree ("workspace_id","external_id");
--> statement-breakpoint
CREATE TABLE "ops_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"external_id" varchar(128) NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_ledger" ADD CONSTRAINT "ops_ledger_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "ops_ledger_workspace_external_idx" ON "ops_ledger" USING btree ("workspace_id","external_id");
--> statement-breakpoint
CREATE TABLE "ops_sync_state" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"last_imported_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_sync_state" ADD CONSTRAINT "ops_sync_state_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ops_config" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ops_config" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "ops_config_workspace_isolation" ON "ops_config" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ops_plan" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ops_plan" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "ops_plan_workspace_isolation" ON "ops_plan" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ops_suppliers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ops_suppliers" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "ops_suppliers_workspace_isolation" ON "ops_suppliers" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ops_ingredients" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ops_ingredients" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "ops_ingredients_workspace_isolation" ON "ops_ingredients" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ops_flavors" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ops_flavors" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "ops_flavors_workspace_isolation" ON "ops_flavors" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ops_pos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ops_pos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "ops_pos_workspace_isolation" ON "ops_pos" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ops_ledger" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ops_ledger" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "ops_ledger_workspace_isolation" ON "ops_ledger" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ops_sync_state" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ops_sync_state" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "ops_sync_state_workspace_isolation" ON "ops_sync_state" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
