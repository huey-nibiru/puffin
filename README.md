# Nooly Support Platform

Internal CX tool. Reviewer sees AI-drafted replies and staged Shopify actions, approves / edits / overrides. Invite-only, tenant-scoped, Google sign-in.

## Status

**Live:**

- Next.js 16 (App Router, TS, Tailwind v4) on Neon Postgres
- Auth.js v5 with Google, invite-only via `memberships` / `pending_invites`
- Sign-in and no-access pages built to spec (see `app/signin`, `app/no-access`)
- Middleware protecting all app routes; tenant + role attached to session
- Static React queue mockup preserved at `/mockup/approval-queue.html` — the reference for the queue port

**Not yet built:**

- Real queue pages (currently just the placeholder in `app/queue/page.tsx`)
- Timeline + event log, reopened tickets, Open Loops route — per `docs/roadmap.md`
- Patterns and Connections pages
- Incremental Gmail authorization (mailbox scopes requested at Connect time, not at sign-in)
- Shopify integration (schema + action executor + outcome verifier)
- Cron endpoints for outcome checks

## Quick start

```bash
git clone git@github.com:rachidmacer/nooly-support-platform.git
cd nooly-support-platform/support-docs/
npm install
cp .env.example .env         # fill in values — see docs/local-dev.md
npm run db:migrate
npm run db:seed              # seeds a pending owner invite (edit scripts/seed.mjs first)
npm run dev
```

Then http://localhost:3000/signin. Full env + Google Cloud setup steps in [docs/local-dev.md](docs/local-dev.md).

## Repo tour

```
app/
  (auth)/SigninCanvas.tsx    Dark live-queue canvas shared by /signin and /no-access
  api/auth/[...nextauth]/    Auth.js route handlers
  no-access/                  Signed in but no membership
  queue/                      Placeholder — where the real queue will live
  signin/                     Invite-only Google sign-in
  layout.tsx, page.tsx, globals.css
drizzle/                      Generated migrations. Do not hand-edit.
lib/
  auth.ts, auth.config.ts     Auth.js config + edge-safe subset for middleware
  db.ts, schema.ts            Drizzle client + full schema
middleware.ts                 Route protection
public/mockup/                Original React queue mockup (reference for the port)
scripts/
  migrate.mjs, seed.mjs       DB scripts (run via npm run db:*)
get-refresh-token.mjs         One-time Gmail OAuth script (only for the mailbox integration)
```

Component map, request flows, and design-token conventions in [docs/architecture.md](docs/architecture.md). Priority-ordered next steps in [docs/roadmap.md](docs/roadmap.md).
