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
const globalForPg = globalThis as unknown as {
	pgPool?: Pool;
	pgRawConnect?: () => Promise<PoolClient>;
};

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
// Captured once. Later reloads replace pool.connect, and binding again would
// call the wrapper, which never invokes pg-pool's callback and hangs queries.
const rawConnect =
	globalForPg.pgRawConnect ??
	(pool.connect.bind(pool) as () => Promise<PoolClient>);
if (process.env.NODE_ENV !== "production") {
	globalForPg.pgPool = pool;
	globalForPg.pgRawConnect = rawConnect;
}

const TRANSIENT_DB_CODES = new Set([
	"08P01",
	"08000",
	"08001",
	"08003",
	"08006",
	"57P01",
	"57P02",
	"57P03",
	"53300",
]);

/** Neon suspends idle compute and the pooler drops the socket mid-query. */
function isTransientDbError(error: unknown): boolean {
	if (!error || typeof error !== "object") return false;
	const code =
		"code" in error && typeof error.code === "string" ? error.code : "";
	if (TRANSIENT_DB_CODES.has(code)) return true;
	const message = error instanceof Error ? error.message : "";
	return /server shutting down|connection terminated|connection reset|ECONNRESET|ETIMEDOUT|ECONNREFUSED|EPIPE|Client has encountered a connection error|terminating connection/i.test(
		message,
	);
}

function releaseClient(client: PoolClient, error?: unknown) {
	if (error && isTransientDbError(error)) {
		client.release(error instanceof Error ? error : new Error(String(error)));
		return;
	}
	client.release();
}

function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withConnectionRetry<T>(run: () => Promise<T>): Promise<T> {
	let lastError: unknown;
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			return await run();
		} catch (error) {
			lastError = error;
			if (!isTransientDbError(error) || attempt === 2) throw error;
			await sleep(attempt === 0 ? 300 : 800);
		}
	}
	throw lastError;
}

async function checkout(): Promise<PoolClient> {
	return withConnectionRetry(() => rawConnect());
}

type QueryableClient = PoolClient & {
	__puffinQuery?: PoolClient["query"];
};

async function runQuery(
	client: PoolClient,
	args: unknown[],
): Promise<QueryResult> {
	const query = (client as QueryableClient).__puffinQuery ?? client.query;
	return (query as (...params: unknown[]) => Promise<QueryResult>).apply(
		client,
		args,
	);
}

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

async function activeUserId(): Promise<string | null> {
	const { actorIdForQuery } = await import("@/lib/workspace");
	return actorIdForQuery();
}

async function applyRequestScope(
	query: (text: string, values?: unknown[]) => Promise<unknown>,
): Promise<boolean> {
	const workspaceId = await activeWorkspaceId();
	const userId = await activeUserId();
	if (!workspaceId && !userId) return false;
	if (workspaceId) {
		await query("SELECT set_config('app.workspace_id', $1, true)", [workspaceId]);
	}
	if (userId) {
		await query("SELECT set_config('app.user_id', $1, true)", [userId]);
	}
	return true;
}

// Every statement on a checked-out client runs inside one transaction so
// set_config(..., true) cannot leak to the next borrower of the connection.
const scopedClients = new WeakSet<PoolClient>();

pool.connect = (async () => {
	const client = await checkout();
	if (scopedClients.has(client)) return client;
	scopedClients.add(client);
	const original = client.query.bind(client) as PoolClient["query"];
	(client as QueryableClient).__puffinQuery = original;
	let open = false;
	client.query = (async (...args: unknown[]) => {
		const text = queryText(args[0]);
		const result = await (original as (...params: unknown[]) => Promise<QueryResult>)(
			...args,
		);
		if (!open && /^\s*BEGIN\b/i.test(text)) {
			open = true;
			await applyRequestScope((sql, values) => original(sql, values));
		}
		if (/^\s*(COMMIT|ROLLBACK)\b/i.test(text)) open = false;
		return result;
	}) as PoolClient["query"];
	return client;
}) as Pool["connect"];

pool.query = (async (...args: unknown[]) => {
	return withConnectionRetry(async () => {
		const client = await checkout();
		let scoped = false;
		try {
			const workspaceId = await activeWorkspaceId();
			const userId = await activeUserId();
			scoped = Boolean(workspaceId || userId);
			if (scoped) await client.query("BEGIN");
			if (workspaceId) {
				await client.query("SELECT set_config('app.workspace_id', $1, true)", [workspaceId]);
			}
			if (userId) {
				await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
			}
			const result = await runQuery(client, args);
			if (scoped) await client.query("COMMIT");
			client.release();
			return result;
		} catch (error) {
			if (scoped) {
				try {
					await client.query("ROLLBACK");
				} catch {
					// The connection is discarded by release after a failed rollback.
				}
			}
			releaseClient(client, error);
			throw error;
		}
	});
}) as Pool["query"];

/** Queries that must see every workspace: workspaces and memberships. */
export async function unscopedQuery<T extends Record<string, unknown>>(
	text: string,
	values: unknown[] = [],
): Promise<T[]> {
	return withConnectionRetry(async () => {
		const client = await checkout();
		try {
			const result = await runQuery(client, [text, values]);
			client.release();
			return result.rows as T[];
		} catch (error) {
			releaseClient(client, error);
			throw error;
		}
	});
}

export type UnscopedQuery = <T extends Record<string, unknown>>(
	text: string,
	values?: unknown[],
) => Promise<T[]>;

/** One connection, BEGIN/COMMIT, no workspace setting. Rolls back on throw. */
export async function withUnscopedTransaction<T>(
	fn: (query: UnscopedQuery) => Promise<T>,
): Promise<T> {
	return withConnectionRetry(async () => {
		const client = await checkout();
		const query = (async <T extends Record<string, unknown>>(text: string, values: unknown[] = []) => {
			const result = await runQuery(client, [text, values]);
			return result.rows as T[];
		}) as UnscopedQuery;
		try {
			await runQuery(client, ["BEGIN"]);
			const value = await fn(query);
			await runQuery(client, ["COMMIT"]);
			client.release();
			return value;
		} catch (error) {
			try {
				await runQuery(client, ["ROLLBACK"]);
			} catch {
				// The connection is released below.
			}
			releaseClient(client, error);
			throw error;
		}
	});
}

export const db = drizzle({ client: pool, schema });
