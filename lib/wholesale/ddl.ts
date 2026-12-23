import { unscopedQuery } from "@/db";

const STATEMENTS = [
	`CREATE TABLE IF NOT EXISTS wholesale_customers (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		external_id varchar(320) NOT NULL,
		shopify_customer_id varchar(64),
		email varchar(320) NOT NULL DEFAULT '',
		name varchar(255) NOT NULL DEFAULT '',
		company varchar(255) NOT NULL DEFAULT '',
		tags text NOT NULL DEFAULT '',
		orders integer NOT NULL DEFAULT 0,
		order_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
		spent numeric(12, 2) NOT NULL DEFAULT '0',
		stage varchar(64) NOT NULL DEFAULT 'Outreach sent',
		waiting_on varchar(16) NOT NULL DEFAULT 'them',
		owner varchar(255) NOT NULL DEFAULT '',
		city varchar(64) NOT NULL DEFAULT 'Other',
		area varchar(255) NOT NULL DEFAULT '',
		address text NOT NULL DEFAULT '',
		lat numeric(10, 6),
		lng numeric(10, 6),
		approx boolean NOT NULL DEFAULT true,
		next_step text NOT NULL DEFAULT '',
		notes text NOT NULL DEFAULT '',
		last_touch varchar(16) NOT NULL DEFAULT '',
		first_contact varchar(16) NOT NULL DEFAULT '',
		source varchar(64) NOT NULL DEFAULT '',
		ordered_at varchar(16) NOT NULL DEFAULT '',
		thread text NOT NULL DEFAULT '',
		log jsonb NOT NULL DEFAULT '[]'::jsonb,
		verified boolean,
		wholesale boolean,
		wholesale_manual boolean NOT NULL DEFAULT false,
		wholesale_why text NOT NULL DEFAULT '',
		updated_by varchar(255) NOT NULL DEFAULT '',
		created_at timestamptz NOT NULL DEFAULT now(),
		updated_at timestamptz NOT NULL DEFAULT now(),
		UNIQUE (workspace_id, external_id)
	)`,
	`CREATE INDEX IF NOT EXISTS wholesale_customers_workspace_email_idx
		ON wholesale_customers (workspace_id, email)`,
	`CREATE TABLE IF NOT EXISTS wholesale_shipments (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		from_place jsonb,
		to_place jsonb,
		carrier varchar(255) NOT NULL DEFAULT '',
		mode varchar(64) NOT NULL DEFAULT 'LTL',
		ref varchar(128) NOT NULL DEFAULT '',
		pallets varchar(32) NOT NULL DEFAULT '',
		contents text NOT NULL DEFAULT '',
		pickup_at timestamptz,
		eta_at timestamptz,
		delivered_at timestamptz,
		status varchar(64) NOT NULL DEFAULT 'Booked',
		track_url text NOT NULL DEFAULT '',
		notes text NOT NULL DEFAULT '',
		checkins jsonb NOT NULL DEFAULT '[]'::jsonb,
		updated_by varchar(255) NOT NULL DEFAULT '',
		created_at timestamptz NOT NULL DEFAULT now(),
		updated_at timestamptz NOT NULL DEFAULT now()
	)`,
	`CREATE TABLE IF NOT EXISTS wholesale_sites (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		name varchar(255) NOT NULL,
		short varchar(64) NOT NULL DEFAULT '',
		kind varchar(64) NOT NULL DEFAULT 'Warehouse',
		contact varchar(255) NOT NULL DEFAULT '',
		address text NOT NULL DEFAULT '',
		lat numeric(10, 6),
		lng numeric(10, 6),
		approx boolean NOT NULL DEFAULT false,
		updated_by varchar(255) NOT NULL DEFAULT '',
		created_at timestamptz NOT NULL DEFAULT now(),
		updated_at timestamptz NOT NULL DEFAULT now()
	)`,
	`CREATE TABLE IF NOT EXISTS wholesale_sync_state (
		workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
		last_synced_at timestamptz,
		last_error text,
		status varchar(32) NOT NULL DEFAULT 'idle',
		updated_at timestamptz NOT NULL DEFAULT now()
	)`,
	`CREATE TABLE IF NOT EXISTS wholesale_webhook_receipts (
		id varchar(128) PRIMARY KEY,
		workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		topic varchar(64) NOT NULL,
		created_at timestamptz NOT NULL DEFAULT now()
	)`,
	`ALTER TABLE wholesale_customers ENABLE ROW LEVEL SECURITY`,
	`ALTER TABLE wholesale_customers FORCE ROW LEVEL SECURITY`,
	`DROP POLICY IF EXISTS wholesale_customers_workspace_isolation ON wholesale_customers`,
	`CREATE POLICY wholesale_customers_workspace_isolation ON wholesale_customers
		USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
		WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`,
	`ALTER TABLE wholesale_shipments ENABLE ROW LEVEL SECURITY`,
	`ALTER TABLE wholesale_shipments FORCE ROW LEVEL SECURITY`,
	`DROP POLICY IF EXISTS wholesale_shipments_workspace_isolation ON wholesale_shipments`,
	`CREATE POLICY wholesale_shipments_workspace_isolation ON wholesale_shipments
		USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
		WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`,
	`ALTER TABLE wholesale_sites ENABLE ROW LEVEL SECURITY`,
	`ALTER TABLE wholesale_sites FORCE ROW LEVEL SECURITY`,
	`DROP POLICY IF EXISTS wholesale_sites_workspace_isolation ON wholesale_sites`,
	`CREATE POLICY wholesale_sites_workspace_isolation ON wholesale_sites
		USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
		WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`,
	`ALTER TABLE wholesale_sync_state ENABLE ROW LEVEL SECURITY`,
	`ALTER TABLE wholesale_sync_state FORCE ROW LEVEL SECURITY`,
	`DROP POLICY IF EXISTS wholesale_sync_state_workspace_isolation ON wholesale_sync_state`,
	`CREATE POLICY wholesale_sync_state_workspace_isolation ON wholesale_sync_state
		USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
		WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`,
];

let ready: Promise<void> | null = null;

export function ensureWholesaleSchema(): Promise<void> {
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
