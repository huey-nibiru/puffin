CREATE INDEX IF NOT EXISTS "tickets_customer_email_lower_idx" ON "tickets" USING btree (lower("customer_email"));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_status_assigned_to_idx" ON "tickets" USING btree ("status","assigned_to");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_status_opened_at_idx" ON "tickets" USING btree ("status","opened_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_status_updated_at_idx" ON "tickets" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "emails_ticket_id_received_at_idx" ON "emails" USING btree ("ticket_id","received_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "replies_ticket_id_status_idx" ON "replies" USING btree ("ticket_id","status");
