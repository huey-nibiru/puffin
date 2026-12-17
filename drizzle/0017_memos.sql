CREATE TYPE "public"."memo_kind" AS ENUM('product', 'operation', 'logistics');
--> statement-breakpoint
CREATE TABLE "memos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(160) NOT NULL,
	"kind" "memo_kind" NOT NULL,
	"context" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "memos" ADD CONSTRAINT "memos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "memos_active_idx" ON "memos" USING btree ("active");
--> statement-breakpoint
CREATE INDEX "memos_updated_at_idx" ON "memos" USING btree ("updated_at");
--> statement-breakpoint
ALTER TABLE "replies" DROP CONSTRAINT "replies_briefing_id_ops_briefings_id_fk";
--> statement-breakpoint
ALTER TABLE "replies" DROP COLUMN "briefing_id";
--> statement-breakpoint
DROP TABLE "ops_briefings";
