# Nooly Support Platform

A single-screen mockup of the CX approval queue — the surface where a Nooly team member reviews AI-drafted replies and staged Shopify actions, then approves, edits, or overrides them.

## What's here

- `approval-queue.html` — a single self-contained React + Tailwind file. Renders the Queue and Connections routes. Open it directly, or serve the directory and visit `/approval-queue.html`.
- `.claude/launch.json` — Claude Code preview config; runs `python3 -m http.server 8765` so the mockup can be previewed inside the IDE.

## Run it

Open the HTML file directly:

```bash
open approval-queue.html
```

Or serve the directory (no build step):

```bash
python3 -m http.server 8765
# then visit http://localhost:8765/approval-queue.html
```

## What the mockup covers

- **Two-pane approval queue** — twelve real fixture tickets, seven distinct action states (routine reship, request-info, no-action, escalate, reroute, low-confidence match, guardrail warning).
- **Customer context panel** with support-history flags (repeat-claim vs zero prior replacements, unmatched email, churn risk on first-subscription order).
- **Connections page** — active integrations, capability gaps with escalation counts, available/coming-soon grids, pinned security block.
- **Plain-language copy** throughout — no tool names, no jargon, dollar impact visible on every action.

## Design tokens

Light paper canvas · acid-green accent reserved for pending approval · alarm red reserved for irreversible actions and unverified matches · Geist for UI, Geist Mono for machine-generated content · hairline borders instead of shadows.

## Keyboard

`J`/`K` or arrows — move · `Enter` — approve · `X` — select for batch · `Shift+A` — approve selected · `S` — come back to it · `E` — edit reply · `O` — do something else.
