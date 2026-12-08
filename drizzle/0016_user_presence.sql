ALTER TABLE "users" ADD COLUMN "presence" varchar(16) DEFAULT 'offline' NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "presence_seen_at" timestamp with time zone;
