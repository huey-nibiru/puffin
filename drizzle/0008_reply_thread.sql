-- Replies can belong to a Gmail thread before triage promotes that thread
-- to a ticket. ticket_id stays set for classified tickets.

ALTER TABLE "replies" ALTER COLUMN "ticket_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "replies" ADD COLUMN IF NOT EXISTS "gmail_thread_id" varchar(255);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "replies_gmail_thread_id_idx" ON "replies" USING btree ("gmail_thread_id");
