import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const db = drizzle(pool);

console.log("Running migrations against DATABASE_URL host:",
  new URL(process.env.DATABASE_URL).host);

await migrate(db, { migrationsFolder: "./drizzle" });
console.log("Migrations applied.");
await pool.end();
