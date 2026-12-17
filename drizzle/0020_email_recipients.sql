ALTER TABLE "emails" ADD COLUMN "to_recipients" jsonb;
--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "cc_recipients" jsonb;
--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "bcc_recipients" jsonb;
--> statement-breakpoint
ALTER TABLE "replies" ADD COLUMN "to_recipients" jsonb;
--> statement-breakpoint
ALTER TABLE "replies" ADD COLUMN "cc_recipients" jsonb;
--> statement-breakpoint
ALTER TABLE "replies" ADD COLUMN "bcc_recipients" jsonb;
