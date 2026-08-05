# Architecture

## Stack

- **Next.js 16** — App Router, React 19, TypeScript, Tailwind v4 (via `@tailwindcss/postcss`)
- **Auth.js v5 (beta)** — Google OAuth only, database sessions, Drizzle adapter
- **Drizzle ORM + `pg`** against **Neon Postgres**
- **googleapis** — used only by `get-refresh-token.mjs` for the eventual Gmail integration

Node 20+. Package manager is npm (lockfile committed). `"type": "module"` — everything is ESM.

## Request flows

### Sign-in

```
GET /signin
  → SignInClient.tsx renders form + SigninCanvas
  → user clicks Continue with Google
  → next-auth/react signIn("google") → /api/auth/signin/google
  → Google consent (scopes: openid email profile — nothing more)
  → Google → /api/auth/callback/google
  → Auth.js signIn() callback (lib/auth.ts)
      - lookup membership by verified email
      - if active membership → allow
      - if pending invite → allow (createUser event will promote it)
      - if revoked → /signin?error=revoked
      - if nothing → /no-access
  → Auth.js creates users row (first time), session row, session cookie
  → createUser event → promote pending_invites → memberships (idempotent)
  → redirect to callbackUrl (default /)
  → / → app/page.tsx → server-side auth() → redirect to /queue or /no-access
```

Only `openid email profile` is requested. Gmail scopes are deliberately not
asked for at sign-in — they'll be requested via incremental authorization
when someone clicks Connect on the Connections screen. Don't add them
to `lib/auth.ts` provider params.

### Per-request auth

```
Any request
  → middleware.ts (from lib/auth.config.ts — the edge-safe Auth.js subset)
  → if path is /signin, /no-access, /api/auth/*, /api/cron/*, /mockup/*, or
    Next static → pass through
  → else if no session → redirect /signin
  → else pass through
Server component or route handler:
  const session = await auth();       // from lib/auth.ts
  session.user.id
  session.tenantId                     // scope every DB query by this
  session.role                         // 'owner' | 'agent' | null
  session.approvalLimitCents           // agent's cap; null for owner
```

Two things to enforce in every new query and route:

1. **Filter by `session.tenantId`.** Not optional. One missing filter is a
   cross-tenant leak. When you write query helpers, take `tenantId` as a
   required argument. Don't trust call sites to remember.
2. **Check `session.role` for owner-only actions** (Settings, Connections,
   invites, membership changes). Middleware only decides "signed in or
   not" — role gating lives in the page / route.

### Cron / background jobs

Cron endpoints go under `/api/cron/*`. Middleware exempts them because
they run without a session. Guard each one with a shared-secret header
(`x-cron-key` vs an env var). Add the check in the handler, not in
middleware — middleware is edge, and shared-secret validation belongs
with the endpoint.

## Data model

See `lib/schema.ts` for the source of truth.

**Auth.js tables** (verbatim from `@auth/drizzle-adapter`): `users`,
`accounts` (OAuth provider links), `sessions`, `verificationTokens`.

**Tenant tables:**

- `tenants` — `id, name, shopify_domain, created_at`
- `memberships` — pk `(user_id, tenant_id)`. Carries `role`,
  `approval_limit_cents`, `invited_by`, `invited_at`, `accepted_at`,
  `revoked_at`. Sign-in checks for an active (not-revoked) row.
- `pending_invites` — pk `email`. A row here is a queued membership for
  an account that hasn't signed in yet. The `createUser` event in
  `lib/auth.ts` promotes it to a real `memberships` row on first
  Google sign-in.

**Not yet in the schema** — will need to be added as features land:

- `tickets`, `actions`, `events`, `connections` (see `docs/roadmap.md`
  and the execution-and-history addendum). Add `tenant_id` to each
  when created; backfilling later is painful.

## Design tokens

Defined in `app/globals.css`. Reserved uses that must not drift:

- `--accent` (acid green) — **pending review only**. Anything else neon
  dilutes the signal in the queue.
- `--alarm` (red) — irreversible actions and unmatched customers only.
- `--ai-*` — the one machine-inference marker per screen (the detected
  reason). Never on approve buttons, staged actions, or queue rows.
- Hairline borders, no shadows. Footer is the one exception in the
  mockup.
- Geist for UI, Geist Mono for machine-generated content (IDs, SKUs,
  timestamps, dollar amounts).

## Extension points

**Add a page:** create `app/<route>/page.tsx`. Middleware protects it
by default. Read the session server-side with `await auth()` and
filter queries by `session.tenantId`.

**Add a DB table:** edit `lib/schema.ts`, then
`npm run db:generate` → review the SQL in `drizzle/` → `npm run db:migrate`.
Include `tenant_id` from day one on anything customer-scoped.

**Add an API route:** `app/api/<route>/route.ts`. Middleware protects
`/api/*` except `/api/auth/*` and `/api/cron/*`. For cron, add a
shared-secret header check in the handler.

**Add a role-gated action:** check `session.role === 'owner'` (or
`approvalLimitCents` for agent limits) in the route handler / server
action. Never rely on hiding UI alone.

**Add a membership:** insert into `pending_invites` for a new email, or
into `memberships` if the user has already signed in. `scripts/seed.mjs`
is idempotent — repurpose it, or write ad-hoc SQL against Neon.

**Revoke access:** call `revokeMembership(userId, tenantId)` from
`lib/auth.ts`. It sets `revoked_at` and deletes active sessions so the
next request bounces.
