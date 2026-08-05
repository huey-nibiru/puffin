import pg from "pg";

const { Pool } = pg;

const OWNER_EMAIL = "rmacer100@gmail.com";
const TENANT_NAME = "Nooly";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const client = await pool.connect();

try {
  await client.query("BEGIN");

  // Upsert tenant by name (idempotent for local re-seeding).
  const tenantRes = await client.query(
    `INSERT INTO tenants (name) VALUES ($1)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [TENANT_NAME],
  );
  let tenantId = tenantRes.rows[0]?.id;
  if (!tenantId) {
    const existing = await client.query(
      `SELECT id FROM tenants WHERE name = $1 LIMIT 1`,
      [TENANT_NAME],
    );
    tenantId = existing.rows[0].id;
  }

  // If the owner has already signed in once, users.id exists — attach a
  // membership directly. Otherwise queue a pending_invite that gets
  // promoted at first sign-in.
  const userRes = await client.query(
    `SELECT id FROM users WHERE lower(email) = lower($1) LIMIT 1`,
    [OWNER_EMAIL],
  );

  if (userRes.rowCount > 0) {
    const userId = userRes.rows[0].id;
    await client.query(
      `INSERT INTO memberships (user_id, tenant_id, role, approval_limit_cents, accepted_at)
       VALUES ($1, $2, 'owner', NULL, NOW())
       ON CONFLICT (user_id, tenant_id)
       DO UPDATE SET role = 'owner', approval_limit_cents = NULL, revoked_at = NULL`,
      [userId, tenantId],
    );
    console.log(`Seeded active owner membership for ${OWNER_EMAIL} in tenant ${tenantId}.`);
  } else {
    await client.query(
      `INSERT INTO pending_invites (email, tenant_id, role, approval_limit_cents)
       VALUES (lower($1), $2, 'owner', NULL)
       ON CONFLICT (email)
       DO UPDATE SET tenant_id = EXCLUDED.tenant_id,
                     role = 'owner',
                     approval_limit_cents = NULL`,
      [OWNER_EMAIL, tenantId],
    );
    console.log(`Queued pending owner invite for ${OWNER_EMAIL} in tenant ${tenantId}.`);
    console.log(`It becomes an active membership on that account's first Google sign-in.`);
  }

  await client.query("COMMIT");
} catch (e) {
  await client.query("ROLLBACK");
  console.error("Seed failed:", e.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
