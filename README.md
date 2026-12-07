# Support desk for Shopify

A support desk for anyone with a Shopify store. Connect the shop and the support inbox. Customer email becomes a ticket with the matching order, a proposed resolution, and a reply an agent sends after approving any change to the shop.

## What it does

Inbound mail from the store's Gmail inbox becomes a ticket. Each ticket carries:

- The customer and the matching Shopify order
- A reason, such as a damaged item, a refund, a missing item, a tracking question, or a general inquiry
- A proposed action: refund, replacement, cancellation, subscription change, tracking, or a plain reply
- A draft reply written from the store's playbook

An agent claims the ticket, reviews the proposal, edits the reply, and sends it from the store's mailbox. Refunds, replacements, cancellations, and subscription changes run only after that person confirms them.

Shopify Flow alerts for a damaged order land in their own list, so they stay out of the inbox.

## A workspace per store

Each Shopify store is a workspace.

- Mailbox, from-name, and ticket prefix
- Response playbook that shapes drafts
- Contact-form branding
- Shopify, Gmail, Slack, and Recharge credentials

Agents sign in with Google by invitation. A person who works more than one store switches workspace. Each store's tickets, mail, and keys stay on that workspace.

## How a store starts

1. Install the app in the Shopify admin. That creates the workspace and opens the desk inside the store.
2. Invite the people who answer customers. They can also sign in with Google.
3. Connect the Gmail address customers already write to.
4. Write a short playbook so drafts sound like the brand.
5. Share the contact form, or let the existing inbox flow into the queue.

Slack hands a ticket to the team. Recharge covers stores that sell subscriptions.

## What an agent works

- **Open.** Unclaimed tickets waiting for someone.
- **My tickets.** Tickets that agent has claimed, including new customer replies.
- **Conversation.** The thread, internal notes, and the reply box.
- **Ticket details.** Assignment, the matched order, the customer profile, and the proposed action.
- **Store.** Live customers and products, and a checkout link when the customer needs to reorder.

## Stack

Next.js, Postgres, and Drizzle. Agents sign in with Google. The inbox is Gmail. The shop is Shopify.

## Configuration

Copy `.env.example` to `.env` and configure:

### Required Settings

- `DATABASE_URL` - PostgreSQL connection string
- `ANTHROPIC_API_KEY` - Claude API key for AI features
- `SHOPIFY_SHOP_DOMAIN` - Your Shopify store domain
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` - Gmail OAuth credentials
- `NEXTAUTH_SECRET` - Secret for NextAuth.js sessions

### AI Features (Phase 1)

The app uses Claude AI to power:

1. **Auto-drafted replies** - Every ticket gets a proposed response based on customer context and store playbook
2. **Ticket summaries** - AI-generated summaries regenerate when new messages arrive
3. **Auto-labels** - Tickets are tagged with contextual labels (e.g., "where-is-my-order", "vip-customer")
4. **Translation** - Automatic language detection and bidirectional translation

Configure labels with `TICKET_LABELS` (comma-separated):
```bash
TICKET_LABELS=where-is-my-order,damaged-item,late-delivery,refund-request,urgent,vip-customer
```

If not set, uses built-in defaults covering order status, product issues, returns, and customer priority.

### Extended Shopify Actions & Approval Controls (Phase 2)

Phase 2 adds advanced order management and safety controls:

**New Shopify Actions:**
- Refund to store credit (gift card)
- Reship order (selected items)
- Change shipping address
- Modify order items (add/remove/change quantities)
- Hold/release fulfillment
- Create draft order with payment link
- Tag orders

**Safety Controls:**
- Per-action enable/disable and approval requirements
- Refund limits (percentage, amount, daily caps)
- Approval modes (draft-only, approve-first, auto-with-restrictions)
- Topic-based handover rules
- Customer-requested human escalation

Configure refund limits:
```bash
REFUND_MAX_PERCENTAGE=100
REFUND_MAX_AMOUNT=500
REFUND_DAILY_MAX_AMOUNT=5000
REFUND_DAILY_MAX_COUNT=100
```

Configure approval mode:
```bash
APPROVAL_MODE=approve_first
APPROVAL_HANDOVER_TOPICS=legal,compliance,fraud
APPROVAL_ALLOW_CUSTOMER_HANDOFF=true
```

See [docs/PHASE2.md](docs/PHASE2.md) for complete Phase 2 documentation.

### Multi-Channel Support (Phase 4)

Phase 4 adds Live Chat, WhatsApp, Instagram, and Facebook channels to the unified inbox:

**New Channels:**
- Live Chat widget (embeddable on storefronts)
- WhatsApp Business (Twilio or Cloud API)
- Instagram Direct messages
- Facebook Messenger

Configure channels at **Settings → Channels**. All channels share the same AI features, Shopify actions, and automations. Replies automatically route back through the correct channel.

```bash
# Use fake providers for testing (no real credentials needed)
USE_FAKE_CHANNELS=true

# WhatsApp via Twilio
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_WHATSAPP_NUMBER=+14155238886

# Instagram / Facebook
INSTAGRAM_PAGE_ID=123456789012345
INSTAGRAM_PAGE_ACCESS_TOKEN=EAAxxxxxxxxxxxxxxxxxxxxx
FACEBOOK_PAGE_ID=123456789012345
FACEBOOK_PAGE_ACCESS_TOKEN=EAAxxxxxxxxxxxxxxxxxxxxx
```

See [docs/PHASE4.md](docs/PHASE4.md) for complete Phase 4 documentation.

### Testing Mode

Set `LLM_PROVIDER=fake` to use deterministic test responses instead of calling Claude API.

## Develop

The Next.js app is the repository root.

```bash
npm install
npm run dev
