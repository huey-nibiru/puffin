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
const pool = new Pool({
	connectionString: process.env.DATABASE_URL!,
	// Modest on purpose: each Vercel Fluid instance holds its own pool, so
	// max here multiplies against instance count against Neon's limit.
	max: 4,
	idleTimeoutMillis: 10_000,
	connectionTimeoutMillis: 8_000,
	allowExitOnIdle: true,
});

// Avoid crashing the whole process if an idle client in the pool errors
// out (e.g. a dropped connection) — log it and let the pool recover.
pool.on("error", (err) => {
	console.error("Unexpected error on idle Postgres client", err);
});

export const db = drizzle({ client: pool, schema });
