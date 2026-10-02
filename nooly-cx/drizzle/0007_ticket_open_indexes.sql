-- Ticket-open lookups. Each index matches one query on that path:
--   emails by gmail thread, ordered by received_at
--   actions for a ticket, ordered by created_at
--   the single pending_approval action on a ticket
--   replies for a ticket, ordered by created_at
--
-- Lock-free apply (run outside a transaction; drizzle-kit migrate cannot,
-- because it wraps the file in one transaction and Postgres rejects
-- CREATE INDEX CONCURRENTLY there):
--
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "emails_gmail_thread_id_received_at_idx"
--     ON "emails" USING btree ("gmail_thread_id","received_at");
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "actions_ticket_id_created_at_idx"
--     ON "actions" USING btree ("ticket_id","created_at");
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "actions_ticket_id_pending_idx"
--     ON "actions" USING btree ("ticket_id") WHERE "status" = 'pending_approval';
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "replies_ticket_id_created_at_idx"
--     ON "replies" USING btree ("ticket_id","created_at");
--
-- The statements below are the same indexes without CONCURRENTLY so
-- `drizzle-kit migrate` can apply them. IF NOT EXISTS makes a prior
-- concurrent apply a no-op.

CREATE INDEX IF NOT EXISTS "emails_gmail_thread_id_received_at_idx" ON "emails" USING btree ("gmail_thread_id","received_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "actions_ticket_id_created_at_idx" ON "actions" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "actions_ticket_id_pending_idx" ON "actions" USING btree ("ticket_id") WHERE "status" = 'pending_approval';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "replies_ticket_id_created_at_idx" ON "replies" USING btree ("ticket_id","created_at");
