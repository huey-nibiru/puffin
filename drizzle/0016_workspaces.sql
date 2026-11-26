CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(64) NOT NULL,
	"name" varchar(255) NOT NULL,
	"support_from_name" varchar(255) NOT NULL,
	"support_from_email" varchar(320) NOT NULL,
	"ticket_prefix" varchar(32) NOT NULL,
	"signature" text NOT NULL,
	"playbook" text DEFAULT '' NOT NULL,
	"catalog" jsonb,
	"form_brand" jsonb,
	"shopify_shop_domain" varchar(255),
	"shopify_access_token" text,
	"shopify_refresh_token" text,
	"shopify_scope" text,
	"shopify_token_expires_at" timestamp with time zone,
	"gmail_mailbox" varchar(320),
	"gmail_connected" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_slug_idx" ON "workspaces" USING btree ("slug");
--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_shopify_shop_domain_idx" ON "workspaces" USING btree ("shopify_shop_domain");
--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "user_role" DEFAULT 'agent' NOT NULL,
	"status" "user_status" DEFAULT 'invited' NOT NULL,
	"invited_by" uuid,
	"invited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_workspace_user_idx" ON "memberships" USING btree ("workspace_id","user_id");
--> statement-breakpoint
CREATE INDEX "memberships_user_idx" ON "memberships" USING btree ("user_id");
--> statement-breakpoint
INSERT INTO "workspaces" (
	"slug",
	"name",
	"support_from_name",
	"support_from_email",
	"ticket_prefix",
	"signature",
	"gmail_mailbox"
) VALUES (
	'puffin',
	'Puffin',
	'puffin Syrup',
	'hello@drinkpuffin.com',
	'puffin',
	'Rachid & Johnny',
	'hello@drinkpuffin.com'
);
--> statement-breakpoint
INSERT INTO "memberships" ("workspace_id", "user_id", "role", "status", "invited_by", "invited_at", "approved_at")
SELECT w.id, u.id, u.role, u.status, u.invited_by, u.invited_at, u.approved_at
FROM "users" u
CROSS JOIN "workspaces" w
WHERE w.slug = 'puffin';
--> statement-breakpoint
DO $$
DECLARE
	tbl text;
BEGIN
	FOREACH tbl IN ARRAY ARRAY[
		'tickets',
		'emails',
		'order_updates',
		'attachments',
		'actions',
		'ops_briefings',
		'replies',
		'audit_log',
		'slack_installations'
	]
	LOOP
		EXECUTE format('ALTER TABLE %I ADD COLUMN workspace_id uuid', tbl);
		EXECUTE format(
			'UPDATE %I SET workspace_id = (SELECT id FROM workspaces WHERE slug = %L)',
			tbl,
			'puffin'
		);
		EXECUTE format('ALTER TABLE %I ALTER COLUMN workspace_id SET NOT NULL', tbl);
		EXECUTE format(
			'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE',
			tbl,
			tbl || '_workspace_id_workspaces_id_fk'
		);
		EXECUTE format(
			'ALTER TABLE %I ALTER COLUMN workspace_id SET DEFAULT NULLIF(current_setting(''app.workspace_id'', true), '''')::uuid',
			tbl
		);
		EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
		EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
		EXECUTE format(
			'CREATE POLICY %I ON %I USING (workspace_id = NULLIF(current_setting(''app.workspace_id'', true), '''')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting(''app.workspace_id'', true), '''')::uuid)',
			tbl || '_workspace_isolation',
			tbl
		);
	END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE "integration_env" ADD COLUMN "workspace_id" uuid;
--> statement-breakpoint
UPDATE "integration_env" SET "workspace_id" = (SELECT id FROM workspaces WHERE slug = 'puffin');
--> statement-breakpoint
ALTER TABLE "integration_env" ALTER COLUMN "workspace_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "integration_env" DROP CONSTRAINT "integration_env_pkey";
--> statement-breakpoint
ALTER TABLE "integration_env" ADD CONSTRAINT "integration_env_pkey" PRIMARY KEY ("workspace_id","key");
--> statement-breakpoint
ALTER TABLE "integration_env" ADD CONSTRAINT "integration_env_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "integration_env" ALTER COLUMN "workspace_id" SET DEFAULT NULLIF(current_setting('app.workspace_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "integration_env" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "integration_env" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "integration_env_workspace_isolation" ON "integration_env" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "shopify_selected_apps" ADD COLUMN "workspace_id" uuid;
--> statement-breakpoint
UPDATE "shopify_selected_apps" SET "workspace_id" = (SELECT id FROM workspaces WHERE slug = 'puffin');
--> statement-breakpoint
ALTER TABLE "shopify_selected_apps" ALTER COLUMN "workspace_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "shopify_selected_apps" DROP CONSTRAINT "shopify_selected_apps_pkey";
--> statement-breakpoint
ALTER TABLE "shopify_selected_apps" ADD CONSTRAINT "shopify_selected_apps_pkey" PRIMARY KEY ("workspace_id","app_id");
--> statement-breakpoint
ALTER TABLE "shopify_selected_apps" ADD CONSTRAINT "shopify_selected_apps_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "shopify_selected_apps" ALTER COLUMN "workspace_id" SET DEFAULT NULLIF(current_setting('app.workspace_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "shopify_selected_apps" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "shopify_selected_apps" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "shopify_selected_apps_workspace_isolation" ON "shopify_selected_apps" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint
DROP INDEX "slack_installations_team_id_idx";
--> statement-breakpoint
CREATE UNIQUE INDEX "slack_installations_workspace_team_idx" ON "slack_installations" USING btree ("workspace_id","team_id");
--> statement-breakpoint
CREATE INDEX "tickets_workspace_status_idx" ON "tickets" USING btree ("workspace_id","status");
--> statement-breakpoint
CREATE INDEX "tickets_workspace_gmail_thread_idx" ON "tickets" USING btree ("workspace_id","gmail_thread_id");
--> statement-breakpoint
CREATE INDEX "emails_workspace_classification_idx" ON "emails" USING btree ("workspace_id","classification_status");
--> statement-breakpoint
UPDATE "workspaces"
SET "gmail_connected" = true
WHERE "slug" = 'puffin'
	AND EXISTS (
		SELECT 1 FROM "integration_env" e
		WHERE e.workspace_id = "workspaces".id
			AND e.key = 'GOOGLE_GMAIL_REFRESH_TOKEN'
			AND length(trim(e.value)) > 0
	);
