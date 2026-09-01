ALTER TABLE "users" ADD COLUMN "tickets_closed_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avg_handle_minutes" numeric(8, 2);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "ai_override_rate" numeric(4, 3) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "actions_reviewed_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "refunds_approved_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "open_claimed_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "close_target_daily" integer DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "max_open_tickets" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
UPDATE "users" AS u
SET "open_claimed_count" = sub.cnt
FROM (
	SELECT "assigned_to", count(*)::int AS cnt
	FROM "tickets"
	WHERE "assigned_to" IS NOT NULL AND "status" IN ('open', 'snoozed')
	GROUP BY "assigned_to"
) AS sub
WHERE u."id" = sub."assigned_to";--> statement-breakpoint
UPDATE "users" AS u
SET
	"tickets_closed_count" = sub.cnt,
	"avg_handle_minutes" = sub.avg_min
FROM (
	SELECT
		"assigned_to",
		count(*)::int AS cnt,
		round(avg(extract(epoch from ("resolved_at" - "opened_at")) / 60)::numeric, 2) AS avg_min
	FROM "tickets"
	WHERE "assigned_to" IS NOT NULL AND "status" = 'closed' AND "resolved_at" IS NOT NULL
	GROUP BY "assigned_to"
) AS sub
WHERE u."id" = sub."assigned_to";
