CREATE TABLE "customer_contexts" (
	"email" varchar(320) PRIMARY KEY NOT NULL,
	"email_count" integer DEFAULT 0 NOT NULL,
	"counts_by_type" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"kind" text,
	"summary" text,
	"habits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"shopify_snapshot" jsonb,
	"portrait_updated_at" timestamp with time zone,
	"stale" boolean DEFAULT true NOT NULL,
	"first_email_at" timestamp with time zone,
	"last_email_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "customer_contexts_stale_idx" ON "customer_contexts" USING btree ("updated_at") WHERE "stale" = true;
--> statement-breakpoint
CREATE TABLE "customer_context_emails" (
	"email_id" uuid PRIMARY KEY NOT NULL,
	"customer_email" varchar(320) NOT NULL,
	"email_type" varchar(64) NOT NULL,
	"follow_up" boolean DEFAULT false NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customer_context_emails" ADD CONSTRAINT "customer_context_emails_email_id_emails_id_fk" FOREIGN KEY ("email_id") REFERENCES "public"."emails"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "customer_context_emails_customer_email_idx" ON "customer_context_emails" USING btree ("customer_email");
