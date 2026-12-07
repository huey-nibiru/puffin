# Phase 4: New Channels

Phase 4 adds multi-channel support to the helpdesk, allowing tickets to come from Live Chat, WhatsApp, Instagram, and Facebook in addition to email. All channels share the same unified inbox, AI features (summaries, translations, labels), Shopify actions, and automations from previous phases.

## Overview

### What's New

1. **Live Chat Widget** - Embeddable chat widget for storefronts that creates tickets in real-time
2. **WhatsApp Integration** - Inbound/outbound messages via Twilio or WhatsApp Cloud API
3. **Instagram DMs** - Instagram Direct messages from business pages via Meta Graph API
4. **Facebook Messenger** - Facebook Page messages via Meta Graph API
5. **Unified Inbox** - All channels flow into the same ticket queue with channel badges
6. **Channel-Aware Replies** - Agent replies automatically route back through the correct channel

### Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Unified Inbox                         │
│  (Tickets + Messages from All Channels)                 │
└─────────────────────────────────────────────────────────┘
                           │
       ┌───────────────────┼───────────────────┐
       │                   │                   │
  ┌────▼────┐    ┌────────▼────────┐    ┌────▼────┐
  │  Email  │    │  Live Chat       │    │WhatsApp │
  │ (Gmail) │    │  (Widget)        │    │Instagram│
  │         │    │                  │    │Facebook │
  └─────────┘    └──────────────────┘    └─────────┘
       │                   │                   │
       │                   │                   │
       └───────────────────┼───────────────────┘
                           │
                    Channel Providers
                  (Twilio, Meta, etc.)
```

## Database Schema

### New Tables

#### `channel_configs`
Stores channel connection settings per workspace:

```sql
CREATE TABLE "channel_configs" (
  "id" uuid PRIMARY KEY,
  "workspace_id" uuid NOT NULL,
  "channel" channel_type NOT NULL,  -- email, livechat, whatsapp, instagram, facebook
  "enabled" boolean NOT NULL DEFAULT false,
  "config" jsonb NOT NULL DEFAULT '{}',
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  UNIQUE(workspace_id, channel)
);
```

Configuration format per channel:

- **WhatsApp**: `{ provider: "twilio" | "cloud-api", accountSid, authToken, phoneNumber }`
- **Instagram**: `{ pageId, pageAccessToken, appSecret }`
- **Facebook**: `{ pageId, pageAccessToken, appSecret }`
- **Live Chat**: `{ widgetToken, allowedDomains }`

#### `messages`
Unified message table for all inbound messages (supplements `emails` table):

```sql
CREATE TABLE "messages" (
  "id" uuid PRIMARY KEY,
  "workspace_id" uuid NOT NULL,
  "channel" channel_type NOT NULL,
  "external_id" varchar(255) NOT NULL,       -- Dedup key
  "external_thread_id" varchar(255) NOT NULL,
  "from_identifier" varchar(320) NOT NULL,   -- Email, phone, or social ID
  "from_name" varchar(255),
  "body_text" text,
  "metadata" jsonb,
  "received_at" timestamp NOT NULL,
  "ticket_id" uuid REFERENCES tickets(id),
  "classification_status" email_classification_status NOT NULL DEFAULT 'unclassified',
  -- ... triage fields
  UNIQUE(channel, external_id)
);
```

### Schema Changes

#### `tickets`
Added channel support:

```sql
ALTER TABLE "tickets" 
  ADD COLUMN "channel" channel_type NOT NULL DEFAULT 'email',
  ADD COLUMN "external_thread_id" varchar(255),
  ALTER COLUMN "gmail_thread_id" DROP NOT NULL;
```

#### `replies`
Added channel routing:

```sql
ALTER TABLE "replies"
  ADD COLUMN "channel" channel_type NOT NULL DEFAULT 'email',
  ADD COLUMN "external_thread_id" varchar(255);
```

## Configuration

### Environment Variables

```bash
# Testing mode (uses fake providers, no real API calls)
USE_FAKE_CHANNELS=true

# WhatsApp (Twilio)
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_WHATSAPP_NUMBER=+14155238886

# WhatsApp (Cloud API)
WHATSAPP_PHONE_NUMBER_ID=123456789012345
WHATSAPP_ACCESS_TOKEN=EAAxxxxxxxxxxxxxxxxxxxxx
WHATSAPP_VERIFY_TOKEN=your-webhook-verify-token

# Instagram
INSTAGRAM_PAGE_ID=123456789012345
INSTAGRAM_PAGE_ACCESS_TOKEN=EAAxxxxxxxxxxxxxxxxxxxxx
INSTAGRAM_APP_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
INSTAGRAM_VERIFY_TOKEN=your-webhook-verify-token

# Facebook
FACEBOOK_PAGE_ID=123456789012345
FACEBOOK_PAGE_ACCESS_TOKEN=EAAxxxxxxxxxxxxxxxxxxxxx
FACEBOOK_APP_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
FACEBOOK_VERIFY_TOKEN=your-webhook-verify-token
```

### Admin UI Setup

1. Navigate to **Settings → Channels**
2. Click **Configure** on any channel
3. Enter credentials and enable the channel
4. For Live Chat, copy the widget embed code
5. Configure webhook URLs in your provider dashboards

### Webhook URLs

Configure these in your provider dashboards:

- **WhatsApp**: `https://your-domain.com/api/webhooks/whatsapp`
- **Instagram**: `https://your-domain.com/api/webhooks/instagram`
- **Facebook**: `https://your-domain.com/api/webhooks/facebook`
- **Live Chat**: `https://your-domain.com/api/webhooks/livechat`

Each webhook requires the `x-workspace-id` header to route messages to the correct workspace.

## Channel Providers

### Live Chat

**Embeddable Widget:**
```html
<script>
(function() {
  window.PuffinChatConfig = {
    workspaceId: 'your-workspace-id',
    widgetToken: 'your-widget-token',
    apiUrl: 'https://your-domain.com/api/webhooks/livechat'
  };
  var s = document.createElement('script');
  s.src = 'https://your-domain.com/widget/livechat.js';
  s.async = true;
  document.head.appendChild(s);
})();
</script>
```

**Features:**
- Real-time chat bubble in bottom-right corner
- Visitor identification via email
- Message history persistence
- Long-polling for updates (upgradeable to WebSocket)

### WhatsApp

**Provider Options:**
1. **Twilio** - Easy setup, pay-per-message pricing
2. **WhatsApp Cloud API** - Direct Meta integration, free tier available

**Message Flow:**
- Inbound: Webhook → Parse → Create/Update Ticket
- Outbound: Agent Reply → Twilio/Cloud API → Customer

### Instagram & Facebook

**Provider:** Meta Graph API

**Setup:**
1. Create Meta App at developers.facebook.com
2. Add Messenger/Instagram platforms
3. Subscribe to `messages` webhook events
4. Generate Page Access Token with `pages_messaging` or `instagram_manage_messages`

**Features:**
- Direct messages only (not public comments)
- Automatic user profile enrichment
- Attachment support

## Channel Abstractions

All channels implement the `ChannelProvider` interface:

```typescript
interface ChannelProvider {
  readonly channelType: ChannelType;
  verifyWebhook(payload: unknown, signature: string): boolean;
  parseInboundMessage(payload: unknown): ChannelMessage | null;
  sendMessage(request: SendMessageRequest): Promise<SendMessageResult>;
  getConfigSchema(): Record<string, ConfigField>;
}
```

### Fake Provider

For testing and local development without real credentials:

```typescript
import { FakeChannelProvider, createFakeInboundMessage } from "@/lib/channels/fake-provider";

const provider = new FakeChannelProvider("whatsapp");
const { payload, signature } = createFakeInboundMessage({
  channel: "whatsapp",
  from: "+1234567890",
  text: "Test message",
});

const message = provider.parseInboundMessage(payload);
```

Set `USE_FAKE_CHANNELS=true` or `LLM_PROVIDER=fake` to use fake providers automatically.

## Message Ingestion Flow

1. **Webhook receives message** → `POST /api/webhooks/{channel}`
2. **Verify signature** → Provider-specific verification
3. **Parse payload** → Convert to standard `ChannelMessage`
4. **Check for duplicate** → Idempotent on `(channel, external_id)`
5. **Find or create ticket** → Based on `external_thread_id`
6. **Insert message** → Into `messages` table
7. **Trigger triage** → AI classification, labeling, summary (async)

```typescript
const result = await ingestChannelMessage(workspaceId, "whatsapp", {
  externalId: "WAMsgId_123",
  externalThreadId: "+1234567890",
  fromIdentifier: "+1234567890",
  fromName: "John Doe",
  bodyText: "I need help with my order",
  receivedAt: new Date(),
});
// => { messageId, ticketId, isNewTicket }
```

## Reply Routing

Agent replies automatically route to the correct channel:

```typescript
// In sendTicketReply action:
const ticket = await getTicket(ticketId);

if (ticket.channel === "email") {
  // Use Gmail API
  await sendGmailThreadReply(...);
} else {
  // Use channel provider
  const provider = await getChannelProvider(workspaceId, ticket.channel);
  await provider.sendMessage({
    threadId: ticket.externalThreadId,
    toIdentifier: reply.toEmail, // Contains phone/social ID for non-email
    bodyText: reply.bodyText,
  });
}
```

## Testing

### Unit Tests

```bash
npm test lib/channels
```

Covers:
- Fake provider message parsing and sending
- Channel provider registry
- Message ingestion and deduplication
- Ticket creation from different channels

### Integration Tests

```typescript
// Create a fake inbound WhatsApp message
const { payload, signature } = createFakeInboundMessage({
  channel: "whatsapp",
  from: "+1234567890",
  text: "Order damaged",
});

// Post to webhook
const response = await fetch("/api/webhooks/whatsapp", {
  method: "POST",
  headers: {
    "x-workspace-id": workspaceId,
    "x-twilio-signature": signature,
  },
  body: JSON.stringify(payload),
});

const { ticketId } = await response.json();

// Verify ticket was created
const ticket = await getTicket(ticketId);
expect(ticket.channel).toBe("whatsapp");
```

## Automation Rules

Channels can be used in automation conditions:

```json
{
  "conditions": [
    {
      "type": "channel_is",
      "value": "livechat"
    }
  ],
  "actions": [
    {
      "type": "set_priority",
      "value": "high"
    }
  ]
}
```

Example: "Prioritize all live chat tickets" or "Auto-assign WhatsApp to Spanish-speaking agents."

## UI Components

### Channel Badge

```tsx
import { ChannelBadge } from "@/app/ticket-queue/_shared/channel-badge";

<ChannelBadge channel={ticket.channel} />
// => 📱 WhatsApp
```

Shows on:
- Ticket list rows
- Ticket detail panel
- Queue filters

## Future Enhancements

### Not Included in Phase 4

These are planned for future phases:

1. **SMS** - Direct SMS via Twilio
2. **Slack** - Ticket creation from Slack threads (Phase 3 has notifications only)
3. **Voice/Phone** - Call recording and transcription
4. **Twitter/X** - Public mentions and DMs
5. **WebSocket for Live Chat** - Real-time push instead of polling
6. **Rich Media** - Image/video attachments in non-email channels
7. **Typing Indicators** - Show when agent is typing in live chat

## Migration

To migrate existing email-only workspaces:

1. Run migration: `drizzle-kit push` or `npm run db:migrate`
2. Existing tickets default to `channel='email'`
3. `gmail_thread_id` becomes nullable (non-email channels use `external_thread_id`)
4. No data loss or breaking changes

## Troubleshooting

### Webhooks Not Receiving Messages

1. **Check webhook URL** - Must be publicly accessible HTTPS
2. **Verify signature** - Check provider logs for verification failures
3. **Check workspace ID** - Header must match channel config workspace
4. **Test with curl**:
   ```bash
   curl -X POST https://your-domain.com/api/webhooks/whatsapp \
     -H "x-workspace-id: your-workspace-id" \
     -H "x-twilio-signature: fake-signature" \
     -d '{"MessageSid":"SM123","From":"whatsapp:+1234567890","Body":"Test"}'
   ```

### Channel Not Sending Replies

1. **Check config enabled** - Channel must be enabled in settings
2. **Verify credentials** - Page access tokens, auth tokens not expired
3. **Check provider errors** - See API response in reply `failure_reason`
4. **Test with fake provider** - Set `USE_FAKE_CHANNELS=true` to bypass real API

### Live Chat Widget Not Loading

1. **Check CORS** - Embedding domain must be in `allowedDomains`
2. **Verify embed code** - Workspace ID and widget token must match
3. **Check browser console** - Look for JavaScript errors
4. **Test on localhost** - Widget works without domain restrictions in dev

## Summary

Phase 4 delivers a complete multi-channel helpdesk:

- **4 new channels** beyond email (Live Chat, WhatsApp, Instagram, Facebook)
- **Unified inbox** where all channels share the same ticket queue and AI features
- **Channel-aware routing** ensures replies go back through the correct channel
- **Provider abstraction** with fake/mock implementations for testing
- **Admin-friendly UI** for channel configuration and webhook setup
- **Full test coverage** with deterministic fake providers
- **Zero breaking changes** to existing email tickets

All tickets—regardless of channel—benefit from AI drafts, translations, labels, Shopify actions, macros, assignment, and automations from Phases 1-3.
