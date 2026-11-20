CREATE TABLE "ops_briefings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"items" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_briefings" ADD CONSTRAINT "ops_briefings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "ops_briefings_created_at_idx" ON "ops_briefings" USING btree ("created_at");
--> statement-breakpoint
ALTER TABLE "replies" ADD COLUMN "briefing_id" uuid;
--> statement-breakpoint
ALTER TABLE "replies" ADD COLUMN "original_body_text" text;
--> statement-breakpoint
ALTER TABLE "replies" ADD CONSTRAINT "replies_briefing_id_ops_briefings_id_fk" FOREIGN KEY ("briefing_id") REFERENCES "public"."ops_briefings"("id") ON DELETE set null ON UPDATE no action;
