import { unscopedQuery } from "@/db";

const STATEMENTS = [
	`CREATE TABLE IF NOT EXISTS contact_reasons (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		name varchar(120) NOT NULL,
		position integer NOT NULL DEFAULT 0,
		created_at timestamptz NOT NULL DEFAULT now(),
		UNIQUE (account_id, name)
	)`,
	`CREATE TABLE IF NOT EXISTS inboxes (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		name varchar(120) NOT NULL,
		created_at timestamptz NOT NULL DEFAULT now(),
		UNIQUE (account_id, name)
	)`,
	`CREATE TABLE IF NOT EXISTS labels (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		name varchar(120) NOT NULL,
		created_at timestamptz NOT NULL DEFAULT now(),
		UNIQUE (account_id, name)
	)`,
	`CREATE TABLE IF NOT EXISTS teams (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		name varchar(120) NOT NULL,
		created_at timestamptz NOT NULL DEFAULT now()
	)`,
	`CREATE TABLE IF NOT EXISTS team_members (
		team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
		user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		PRIMARY KEY (team_id, user_id)
	)`,
	`CREATE TABLE IF NOT EXISTS conversations (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		inbox_id uuid REFERENCES inboxes(id) ON DELETE SET NULL,
		assignee_id uuid REFERENCES users(id) ON DELETE SET NULL,
		status varchar(16) NOT NULL DEFAULT 'open',
		contact_reason_id uuid REFERENCES contact_reasons(id) ON DELETE SET NULL,
		created_at timestamptz NOT NULL DEFAULT now(),
		first_customer_message_at timestamptz,
		first_agent_reply_at timestamptz,
		resolved_at timestamptz,
		handled_by_ai boolean NOT NULL DEFAULT false,
		escalated_to_human_at timestamptz,
		imported boolean NOT NULL DEFAULT false,
		agent_reply_count integer NOT NULL DEFAULT 0,
		has_ai_reply boolean NOT NULL DEFAULT false,
		has_human_reply boolean NOT NULL DEFAULT false
	)`,
	`CREATE INDEX IF NOT EXISTS conversations_account_created_idx ON conversations (account_id, created_at)`,
	`CREATE INDEX IF NOT EXISTS conversations_account_resolved_idx ON conversations (account_id, resolved_at)`,
	`CREATE TABLE IF NOT EXISTS messages (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		direction varchar(16) NOT NULL,
		sender_type varchar(16) NOT NULL,
		sender_id uuid REFERENCES users(id) ON DELETE SET NULL,
		is_internal_note boolean NOT NULL DEFAULT false,
		created_at timestamptz NOT NULL DEFAULT now()
	)`,
	`CREATE INDEX IF NOT EXISTS messages_conversation_created_idx ON messages (conversation_id, created_at)`,
	`CREATE INDEX IF NOT EXISTS messages_account_created_idx ON messages (account_id, created_at)`,
	`CREATE TABLE IF NOT EXISTS csat_ratings (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		agent_id uuid REFERENCES users(id) ON DELETE SET NULL,
		rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
		comment text,
		created_at timestamptz NOT NULL DEFAULT now()
	)`,
	`CREATE INDEX IF NOT EXISTS csat_ratings_account_created_idx ON csat_ratings (account_id, created_at)`,
	`CREATE TABLE IF NOT EXISTS ticket_labels (
		ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
		label_id uuid NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
		PRIMARY KEY (ticket_id, label_id)
	)`,
	`CREATE TABLE IF NOT EXISTS conversation_labels (
		conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
		label_id uuid NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
		PRIMARY KEY (conversation_id, label_id)
	)`,
	`CREATE TABLE IF NOT EXISTS business_hours (
		account_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
		timezone varchar(64) NOT NULL DEFAULT 'America/New_York',
		schedule jsonb NOT NULL,
		holidays jsonb NOT NULL DEFAULT '[]'::jsonb
	)`,
	`CREATE TABLE IF NOT EXISTS dashboards (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		name varchar(160) NOT NULL,
		description text,
		is_default boolean NOT NULL DEFAULT false,
		layout jsonb NOT NULL,
		access varchar(16) NOT NULL DEFAULT 'restricted',
		created_at timestamptz NOT NULL DEFAULT now(),
		updated_at timestamptz NOT NULL DEFAULT now()
	)`,
	`CREATE INDEX IF NOT EXISTS dashboards_account_idx ON dashboards (account_id)`,
	`CREATE TABLE IF NOT EXISTS dashboard_shares (
		dashboard_id uuid NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
		principal_type varchar(16) NOT NULL,
		principal_id uuid NOT NULL,
		PRIMARY KEY (dashboard_id, principal_type, principal_id)
	)`,
	`CREATE TABLE IF NOT EXISTS onboarding_tasks (
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		task_key varchar(64) NOT NULL,
		completed_at timestamptz,
		PRIMARY KEY (account_id, task_key)
	)`,
	`CREATE TABLE IF NOT EXISTS stores (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		name varchar(255) NOT NULL,
		domain varchar(255) NOT NULL,
		created_at timestamptz NOT NULL DEFAULT now(),
		UNIQUE (account_id, domain)
	)`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS channel_type varchar(32) NOT NULL DEFAULT 'email'`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS email_address varchar(320)`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS status varchar(32) NOT NULL DEFAULT 'incomplete'`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS store_id uuid`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS outgoing_paused boolean NOT NULL DEFAULT false`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS sender_name_type varchar(32) NOT NULL DEFAULT 'friendly'`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS bcc_email varchar(320)`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS add_business_name boolean NOT NULL DEFAULT false`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS agent_signatures_enabled boolean NOT NULL DEFAULT true`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS ai_signature_enabled boolean NOT NULL DEFAULT true`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS ai_signature text`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS auto_assignment boolean NOT NULL DEFAULT false`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS reassign_reopened_offline boolean NOT NULL DEFAULT false`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS merge_duplicate_emails boolean NOT NULL DEFAULT false`,
	`ALTER TABLE inboxes ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`,
	`CREATE INDEX IF NOT EXISTS inboxes_account_status_idx ON inboxes (account_id, status)`,
	`DO $$ BEGIN
		ALTER TABLE inboxes
			ADD CONSTRAINT inboxes_store_id_fkey
			FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
	EXCEPTION WHEN duplicate_object THEN NULL;
	END $$`,
	`CREATE TABLE IF NOT EXISTS inbox_members (
		inbox_id uuid NOT NULL REFERENCES inboxes(id) ON DELETE CASCADE,
		user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		PRIMARY KEY (inbox_id, user_id)
	)`,
	`CREATE TABLE IF NOT EXISTS inbox_business_hours (
		inbox_id uuid PRIMARY KEY REFERENCES inboxes(id) ON DELETE CASCADE,
		enabled boolean NOT NULL DEFAULT false,
		timezone varchar(64) NOT NULL DEFAULT 'America/New_York',
		schedule jsonb NOT NULL DEFAULT '{}'::jsonb,
		out_of_hours_message text NOT NULL DEFAULT ''
	)`,
	`CREATE TABLE IF NOT EXISTS inbox_csat_settings (
		inbox_id uuid PRIMARY KEY REFERENCES inboxes(id) ON DELETE CASCADE,
		enabled boolean NOT NULL DEFAULT false,
		logo_url text,
		brand_color varchar(7),
		header varchar(200),
		message_html text NOT NULL DEFAULT '',
		rating_words text[],
		sending_delay_minutes integer NOT NULL DEFAULT 0,
		rating_change_window_minutes integer NOT NULL DEFAULT 10,
		review_routing_enabled boolean NOT NULL DEFAULT false,
		positive_redirect_url text,
		positive_query_params jsonb NOT NULL DEFAULT '[]'::jsonb,
		negative_redirect_url text,
		negative_query_params jsonb NOT NULL DEFAULT '[]'::jsonb,
		allowed_label_ids uuid[],
		excluded_senders text[]
	)`,
	`CREATE TABLE IF NOT EXISTS outbound_queue (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		inbox_id uuid NOT NULL REFERENCES inboxes(id) ON DELETE CASCADE,
		payload jsonb NOT NULL,
		created_at timestamptz NOT NULL DEFAULT now(),
		flushed_at timestamptz
	)`,
	`CREATE INDEX IF NOT EXISTS outbound_queue_inbox_idx ON outbound_queue (inbox_id)`,
	`CREATE TABLE IF NOT EXISTS csat_surveys (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		account_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		inbox_id uuid NOT NULL REFERENCES inboxes(id) ON DELETE CASCADE,
		ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
		send_at timestamptz NOT NULL,
		status varchar(16) NOT NULL DEFAULT 'scheduled',
		created_at timestamptz NOT NULL DEFAULT now(),
		UNIQUE (inbox_id, ticket_id)
	)`,
	`CREATE OR REPLACE FUNCTION refresh_conversation_denorm() RETURNS trigger AS $fn$
	DECLARE
		cid uuid;
	BEGIN
		cid := COALESCE(NEW.conversation_id, OLD.conversation_id);
		UPDATE conversations c SET
			agent_reply_count = s.replies,
			has_ai_reply = s.ai_replies > 0,
			has_human_reply = s.human_replies > 0,
			handled_by_ai = c.handled_by_ai OR s.ai_replies > 0,
			first_customer_message_at = COALESCE(s.first_customer, c.first_customer_message_at),
			first_agent_reply_at = s.first_reply,
			escalated_to_human_at = CASE
				WHEN s.ai_replies > 0 AND s.human_replies > 0 THEN s.first_human
				ELSE NULL
			END
		FROM (
			SELECT
				count(*) FILTER (
					WHERE direction = 'outgoing' AND is_internal_note = false AND sender_type IN ('agent', 'ai')
				) AS replies,
				count(*) FILTER (WHERE sender_type = 'ai' AND is_internal_note = false) AS ai_replies,
				count(*) FILTER (
					WHERE sender_type = 'agent' AND direction = 'outgoing' AND is_internal_note = false
				) AS human_replies,
				min(created_at) FILTER (WHERE sender_type = 'customer' AND is_internal_note = false) AS first_customer,
				min(created_at) FILTER (
					WHERE direction = 'outgoing' AND is_internal_note = false AND sender_type IN ('agent', 'ai')
				) AS first_reply,
				min(created_at) FILTER (
					WHERE sender_type = 'agent' AND direction = 'outgoing' AND is_internal_note = false
				) AS first_human
			FROM messages
			WHERE conversation_id = cid
		) s
		WHERE c.id = cid;
		RETURN NULL;
	END;
	$fn$ LANGUAGE plpgsql`,
	`DROP TRIGGER IF EXISTS messages_refresh_conversation ON messages`,
	`CREATE TRIGGER messages_refresh_conversation
		AFTER INSERT OR UPDATE OR DELETE ON messages
		FOR EACH ROW EXECUTE FUNCTION refresh_conversation_denorm()`,
];

let ready: Promise<void> | null = null;

export function ensureAnalyticsSchema(): Promise<void> {
	if (!ready) {
		ready = (async () => {
			for (const statement of STATEMENTS) {
				await unscopedQuery(statement);
			}
		})().catch((error) => {
			ready = null;
			throw error;
		});
	}
	return ready;
}

/** Status write path. Resolved rows keep the moment they closed. */
export async function setConversationStatus(
	conversationId: string,
	status: "open" | "pending" | "snoozed" | "resolved",
	resolvedAt?: Date | null,
): Promise<void> {
	await ensureAnalyticsSchema();
	await unscopedQuery(
		`UPDATE conversations
		 SET status = $2,
		     resolved_at = CASE
		       WHEN $2 = 'resolved' THEN COALESCE($3::timestamptz, resolved_at, now())
		       ELSE NULL
		     END
		 WHERE id = $1`,
		[conversationId, status, resolvedAt ?? null],
	);
}
