ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "general_rules" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "damage_intake" jsonb;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "agent_guidance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"slug" varchar(64) NOT NULL,
	"name" varchar(160) NOT NULL,
	"trigger" text NOT NULL,
	"instructions" text NOT NULL,
	"escalation" text DEFAULT '' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"requires_approval" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "agent_guidance" ADD CONSTRAINT "agent_guidance_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "agent_guidance_workspace_slug_idx" ON "agent_guidance" USING btree ("workspace_id","slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_guidance_workspace_id_idx" ON "agent_guidance" USING btree ("workspace_id");
