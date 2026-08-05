# Roadmap

Priority order. Each item has a spec Rachid can hand over — don't
build from this list alone.

## 1. Execution + timeline + Open Loops

The correctness core. Ships in three sub-steps per the
execution-and-history addendum:

1. **Execution states + events table + inline timeline** — schema
   additions for `actions.state / executed_at / verified_at /
   external_ref`, `tickets.state / reopened_count / thread_id`, and a
   new `events` table. Timeline rendered inline in the ticket detail.
   Every event attributed to `human` / `agent` / `system`.
2. **One outcome check: replacements unfulfilled after 48h.** A cron
   at `/api/cron/verify-fulfillment` guarded by shared secret. When a
   `create_replacement` action executed >48h ago hasn't been
   fulfilled per Shopify, mark it `stalled` and surface on the queue.
3. **Reopening by thread ID.** Inbound mail on an existing Gmail
   thread reopens the ticket rather than creating a new one.
   Reopened tickets jump the queue and show the prior resolution
   sentence at the top of the detail pane.

Open Loops is the same data as the stall queue with a dedicated route.

## 2. Port the queue mockup into pages

`public/mockup/approval-queue.html` is the reference. Real pages need:

- Same visuals (design tokens are already in `app/globals.css`)
- Tenant-scoped ticket queries
- Server components for initial paint, client components for the
  approve / navigate interactions
- Keyboard handlers preserved (J/K, A, E, S, X, /)
- Real fixture rows come from `tickets` + `actions` + `events`, not
  from a hardcoded `FIXTURES` array

## 3. Patterns route

Referenced in the nav but not built. Groups similar tickets by
failure mode (carrier misroute, cap seal defect, etc.) using the
`events` data. Empty until there are enough resolved tickets to group.

## 4. Connections route

The mockup has one already — port it to a real page. Then wire
incremental authorization: clicking Connect on Gmail triggers a
second OAuth grant requesting `gmail.modify` + `gmail.send` on top
of the sign-in scopes. Store the refresh token on `connections`
(new table), never on `sessions`.

## 5. Shopify integration

- `actions` table with `kind`, `payload`, `state`, `external_ref`
  (Shopify order / draft-order / refund ID)
- Executor that reads a staged `action`, calls Shopify Admin API,
  updates state and `external_ref`
- Outcome verifier (see #1) cross-references `external_ref` against
  fulfillment status

## 6. Agent role guardrails

Auth.js is set up for owner / agent already. What's not built:

- Approval-limit gate: agent hits their `approval_limit_cents` cap →
  primary button becomes "Send to owner" instead of "Approve and send"
- Route restrictions: agents can't reach `/settings` or `/connections`
- Owner queue for review-my-agent's-decisions

## Not on the near path

- Cross-channel identity graph (Instagram DMs, phone) — needs
  execution + reopening first
- AI damage assessment — deliberately never (see the Evidence
  addendum)
- Multi-brand — schema supports it via `tenant_id`; UI doesn't yet
- Deploy pipeline — everything is localhost right now

## Where the specs live

Rachid holds the source specs (Google Drive). Each item above has one.
When you start on an item, ask for the spec — don't work from this
summary.
