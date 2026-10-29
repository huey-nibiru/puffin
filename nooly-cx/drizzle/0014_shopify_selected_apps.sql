CREATE TABLE "shopify_selected_apps" (
	"app_id" varchar(255) PRIMARY KEY NOT NULL,
	"handle" varchar(255) NOT NULL,
	"title" varchar(255) NOT NULL,
	"icon_url" text,
	"selected_by" uuid,
	"selected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shopify_selected_apps" ADD CONSTRAINT "shopify_selected_apps_selected_by_users_id_fk" FOREIGN KEY ("selected_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
