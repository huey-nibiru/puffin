import { unscopedQuery } from "@/db";

const DOC_TABLES = [
	"ops_suppliers",
	"ops_ingredients",
	"ops_flavors",
	"ops_pos",
	"ops_ledger",
] as const;

function docTable(name: string): string {
	return `CREATE TABLE IF NOT EXISTS ${name} (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		external_id varchar(128) NOT NULL,
		data jsonb NOT NULL DEFAULT '{}'::jsonb,
		updated_at timestamptz NOT NULL DEFAULT now(),
		UNIQUE (workspace_id, external_id)
	)`;
}

function rls(name: string): string[] {
	return [
		`ALTER TABLE ${name} ENABLE ROW LEVEL SECURITY`,
		`ALTER TABLE ${name} FORCE ROW LEVEL SECURITY`,
		`DROP POLICY IF EXISTS ${name}_workspace_isolation ON ${name}`,
		`CREATE POLICY ${name}_workspace_isolation ON ${name}
			USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
			WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`,
	];
}

const STATEMENTS = [
	`CREATE TABLE IF NOT EXISTS ops_config (
		workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
		data jsonb NOT NULL DEFAULT '{}'::jsonb,
		updated_at timestamptz NOT NULL DEFAULT now()
	)`,
	`CREATE TABLE IF NOT EXISTS ops_plan (
		workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
		data jsonb NOT NULL DEFAULT '{}'::jsonb,
		updated_at timestamptz NOT NULL DEFAULT now()
	)`,
	...DOC_TABLES.map(docTable),
	`CREATE TABLE IF NOT EXISTS ops_sync_state (
		workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
		last_imported_at timestamptz,
		updated_at timestamptz NOT NULL DEFAULT now()
	)`,
	...rls("ops_config"),
	...rls("ops_plan"),
	...DOC_TABLES.flatMap(rls),
	...rls("ops_sync_state"),
];

let ready: Promise<void> | null = null;

export function ensureOperationsSchema(): Promise<void> {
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
