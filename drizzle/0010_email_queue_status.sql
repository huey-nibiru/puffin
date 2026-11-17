ALTER TABLE "emails" ADD COLUMN "queue_status" "ticket_status";--> statement-breakpoint
CREATE INDEX "emails_queue_status_thread_idx" ON "emails" USING btree ("queue_status","gmail_thread_id");
