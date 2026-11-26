import { Pool, type PoolClient, type QueryResult } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

// node-postgres (TCP), not neon-http — the HTTP driver doesn't support
// db.transaction(), which promoteEmailToTicket relies on for the
// idempotency check + thread-continuation logic to be atomic.
//
// Same DATABASE_URL as before: Neon's pooled connection string is a
// standard postgres:// URL and works over plain TCP the same as it did
// over HTTP — no new env var needed.
//
// Dev reloads re-import this module. Keep one pool on globalThis so an
// old pool is not left holding Neon connections while a new one starts.
const globalForPg = globalThis as unknown as { pgPool?: Pool };

/**
 * `pg` currently treats sslmode=require as verify-full and warns that this
 * alias will go away. Keep the strict check instead of accepting the weaker
 * libpq meaning later.
 */
function connectionStringWithVerifiedSsl(connectionString: string): string {
	return connectionString.replace(
		/([?&]sslmode=)(?:prefer|require|verify-ca)(?=&|$)/gi,
		"$1verify-full",
	);
}

function createPool() {
	const pool = new Pool({
		connectionString: connectionStringWithVerifiedSsl(process.env.DATABASE_URL!),
		// Modest on purpose: each Vercel Fluid instance holds its own pool, so
		// max here multiplies against instance count against Neon's limit.
		max: 4,
		idleTimeoutMillis: 10_000,
		connectionTimeoutMillis: 8_000,
		allowExitOnIdle: true,
		// Detect sockets the Neon pooler or a NAT already closed, instead of
		// handing a dead client to the next query.
		keepAlive: true,
		keepAliveInitialDelayMillis: 10_000,
	});

	// Avoid crashing the whole process if an idle client in the pool errors
	// out (e.g. a dropped connection) — log it and let the pool recover.
	pool.on("error", (err) => {
		console.error("Unexpected error on idle Postgres client", err);
	});

	return pool;
}

const pool = globalForPg.pgPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForPg.pgPool = pool;

const rawQuery = pool.query.bind(pool) as (
	queryText: string,
	values?: unknown[],
) => Promise<QueryResult>;
const rawConnect = pool.connect.bind(pool) as () => Promise<PoolClient>;

function queryText(value: unknown): string {
	if (typeof value === "string") return value;
	if (value && typeof value === "object" && "text" in value) {
		return String((value as { text?: unknown }).text ?? "");
	}
	return "";
}

async function activeWorkspaceId(): Promise<string | null> {
	const { workspaceIdForQuery } = await import("@/lib/workspace");
	return workspaceIdForQuery();
}

// Every statement on a checked-out client runs inside one transaction so
// set_config(..., true) cannot leak to the next borrower of the connection.
const scopedClients = new WeakSet<PoolClient>();

pool.connect = (async () => {
	const client = await rawConnect();
	if (scopedClients.has(client)) return client;
	scopedClients.add(client);
	const original = client.query.bind(client) as PoolClient["query"];
	let open = false;
	client.query = (async (...args: unknown[]) => {
		const text = queryText(args[0]);
		const result = await (original as (...params: unknown[]) => Promise<QueryResult>)(
			...args,
		);
		if (!open && /^\s*BEGIN\b/i.test(text)) {
			open = true;
			const workspaceId = await activeWorkspaceId();
			if (workspaceId) {
				await original(
					"SELECT set_config('app.workspace_id', $1, true)",
					[workspaceId],
				);
			}
		}
		if (/^\s*(COMMIT|ROLLBACK)\b/i.test(text)) open = false;
		return result;
	}) as PoolClient["query"];
	return client;
}) as Pool["connect"];

pool.query = (async (...args: unknown[]) => {
	if (args.some((arg) => typeof arg === "function")) {
		return (rawQuery as (...params: unknown[]) => Promise<QueryResult>)(...args);
	}
	const workspaceId = await activeWorkspaceId();
	if (!workspaceId) {
		return (rawQuery as (...params: unknown[]) => Promise<QueryResult>)(...args);
	}
	const client = await rawConnect();
	try {
		await client.query("BEGIN");
		await client.query("SELECT set_config('app.workspace_id', $1, true)", [
			workspaceId,
		]);
		const result = await (
			client.query as (...params: unknown[]) => Promise<QueryResult>
		)(...args);
		await client.query("COMMIT");
		return result;
	} catch (error) {
		try {
			await client.query("ROLLBACK");
		} catch {
			// The connection is discarded by release after a failed rollback.
		}
		throw error;
	} finally {
		client.release();
	}
}) as Pool["query"];

/** Queries that must see every workspace: workspaces and memberships. */
export async function unscopedQuery<T extends Record<string, unknown>>(
	text: string,
	values: unknown[] = [],
): Promise<T[]> {
	const result = await rawQuery(text, values);
	return result.rows as T[];
}

export const db = drizzle({ client: pool, schema });
