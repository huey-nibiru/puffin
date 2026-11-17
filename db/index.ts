import { Pool } from "pg";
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

export const db = drizzle({ client: pool, schema });
