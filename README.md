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

The Next.js app is the repository root. Run Vercel and `npm` from here, not from a nested folder.

```bash
git clone git@github.com:rachidmacer/nooly-support-platform.git
cd nooly-support-platform
npm install
npm run dev
```

Then http://localhost:3000. `customer-form/` is a separate Vite widget and is not part of the Vercel app.

## Repo tour

```
app/                Next.js App Router
customer-form/      Embeddable support form (its own package.json)
db/                 Drizzle client and schema
drizzle/            Generated migrations
lib/                Auth, Gmail, Shopify, Slack
public/
scripts/
vercel.json         Production crons
```
