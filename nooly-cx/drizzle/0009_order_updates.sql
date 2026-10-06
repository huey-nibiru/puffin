CREATE TYPE "public"."order_update_type" AS ENUM('potential_damage');--> statement-breakpoint
CREATE TYPE "public"."order_update_status" AS ENUM('new', 'ticketed', 'dismissed');--> statement-breakpoint
CREATE TABLE "order_updates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "order_update_type" NOT NULL,
	"status" "order_update_status" DEFAULT 'new' NOT NULL,
	"order_id" varchar(64),
	"order_name" varchar(64) NOT NULL,
	"customer_email" varchar(320),
	"customer_name" varchar(255),
	"summary" text NOT NULL,
	"email_id" uuid,
	"ticket_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "order_updates" ADD CONSTRAINT "order_updates_email_id_emails_id_fk" FOREIGN KEY ("email_id") REFERENCES "public"."emails"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_updates" ADD CONSTRAINT "order_updates_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_updates_status_created_at_idx" ON "order_updates" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "order_updates_order_id_idx" ON "order_updates" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_updates_email_id_idx" ON "order_updates" USING btree ("email_id");--> statement-breakpoint
CREATE INDEX "order_updates_ticket_id_idx" ON "order_updates" USING btree ("ticket_id");--> statement-breakpoint
CREATE UNIQUE INDEX "order_updates_email_id_unique_idx" ON "order_updates" USING btree ("email_id");
