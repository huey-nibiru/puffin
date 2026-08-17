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
	// Kept modest deliberately: on Vercel Fluid compute, each warm instance
	// holds its own pool, and instances can scale out concurrently. A high
	// per-instance max here multiplies against instance count and can blow
	// past Neon's total connection limit under load — revisit this number
	// during the performance-optimization pass once real traffic patterns
	// are known, rather than guessing higher now.
	max: 10,
});

// Avoid crashing the whole process if an idle client in the pool errors
// out (e.g. a dropped connection) — log it and let the pool recover.
pool.on("error", (err) => {
	console.error("Unexpected error on idle Postgres client", err);
});

export const db = drizzle({ client: pool, schema });
