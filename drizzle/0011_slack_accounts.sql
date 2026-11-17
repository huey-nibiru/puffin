ALTER TABLE "users" ADD COLUMN "slack_user_id" varchar(32);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "slack_team_id" varchar(32);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "slack_access_token" text;--> statement-breakpoint
CREATE UNIQUE INDEX "users_slack_user_id_idx" ON "users" USING btree ("slack_user_id");--> statement-breakpoint
CREATE TABLE "slack_installations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" varchar(32) NOT NULL,
	"team_name" varchar(255),
	"bot_access_token" text,
	"installed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "slack_installations" ADD CONSTRAINT "slack_installations_installed_by_users_id_fk" FOREIGN KEY ("installed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "slack_installations_team_id_idx" ON "slack_installations" USING btree ("team_id");
