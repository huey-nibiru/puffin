# Phase 2: Extended Shopify Actions & Approval Controls

Phase 2 adds advanced Shopify action capabilities, granular permission controls, refund limits, and flexible approval modes to the puffin support desk.

## Overview

Phase 2 builds on Phase 1's AI-powered ticket handling by:

1. **Expanding Shopify Actions** - Support for 8 new order management actions
2. **Per-Action Permissions** - Enable/disable and configure approval requirements per action
3. **Refund Limits** - Enforce percentage, amount, and daily limits on refunds
4. **Approval Modes** - Draft-only, approve-first, and auto-with-restrictions modes
5. **Handover Rules** - Topic-based escalation and customer-requested human assistance

## New Shopify Actions

### 1. Refund to Store Credit
Issues a refund as a Shopify gift card (store credit) instead of refunding to the original payment method.

**Configuration:**
```bash
ACTION_PERMISSION_REFUND_TO_STORE_CREDIT_ENABLED=true
ACTION_PERMISSION_REFUND_TO_STORE_CREDIT_REQUIRES_APPROVAL=true
```

**What it does:**
- Creates a gift card with the refund amount
- Associates it with the customer's account
- Returns the gift card code to include in the reply

### 2. Reship Order
Creates a complimentary replacement shipment for selected items (identical to issue_replacement).

**Configuration:**
```bash
ACTION_PERMISSION_RESHIP_ORDER_ENABLED=true
ACTION_PERMISSION_RESHIP_ORDER_REQUIRES_APPROVAL=true
```

**What it does:**
- Creates a new draft order with selected items at $0
- Applies free shipping
- Completes the order for fulfillment

### 3. Change Shipping Address
Updates the shipping address on an order that hasn't shipped yet.

**Configuration:**
```bash
ACTION_PERMISSION_CHANGE_SHIPPING_ADDRESS_ENABLED=true
ACTION_PERMISSION_CHANGE_SHIPPING_ADDRESS_REQUIRES_APPROVAL=true
```

**What it does:**
- Updates the order's shipping address in Shopify
- Must be done before fulfillment starts

### 4. Modify Order Items
Add, remove, or change quantities on order line items via Shopify's Order Edit API.

**Configuration:**
```bash
ACTION_PERMISSION_MODIFY_ORDER_ITEMS_ENABLED=true
ACTION_PERMISSION_MODIFY_ORDER_ITEMS_REQUIRES_APPROVAL=true
```

**What it does:**
- Begins an order edit session
- Applies line item changes
- Commits the edit to the order

**Payload example:**
```json
{
  "modifications": [
    { "type": "change_quantity", "lineItemId": "...", "quantity": 3 },
    { "type": "remove", "lineItemId": "..." },
    { "type": "add", "variantId": "...", "quantity": 1 }
  ]
}
```

### 5. Hold Fulfillment
Places a hold on pending fulfillments to prevent shipping.

**Configuration:**
```bash
ACTION_PERMISSION_HOLD_FULFILLMENT_ENABLED=true
ACTION_PERMISSION_HOLD_FULFILLMENT_REQUIRES_APPROVAL=true
```

**What it does:**
- Finds pending fulfillments on the order
- Puts them on hold with a reason note

### 6. Release Fulfillment Hold
Releases a previously held fulfillment to allow shipping.

**Configuration:**
```bash
ACTION_PERMISSION_RELEASE_FULFILLMENT_HOLD_ENABLED=true
ACTION_PERMISSION_RELEASE_FULFILLMENT_HOLD_REQUIRES_APPROVAL=true
```

**What it does:**
- Finds held fulfillments on the order
- Releases the hold

### 7. Create Draft Order with Payment Link
Creates a draft order with a payment invoice URL for the customer.

**Configuration:**
```bash
ACTION_PERMISSION_CREATE_DRAFT_ORDER_ENABLED=true
ACTION_PERMISSION_CREATE_DRAFT_ORDER_REQUIRES_APPROVAL=true
```

**What it does:**
- Creates a Shopify draft order
- Returns an invoice URL to include in the customer reply
- Customer can pay via the link

**Payload example:**
```json
{
  "lineItems": [
    { "variantId": "...", "quantity": 1, "price": 25.00 },
    { "title": "Custom Item", "quantity": 1, "price": 15.00 }
  ],
  "customerEmail": "customer@example.com"
}
```

### 8. Tag Order
Adds tags to an order for organization and automation.

**Configuration:**
```bash
ACTION_PERMISSION_TAG_ORDER_ENABLED=true
ACTION_PERMISSION_TAG_ORDER_REQUIRES_APPROVAL=true
```

**What it does:**
- Adds one or more tags to the order in Shopify

**Payload example:**
```json
{
  "tags": ["urgent", "vip", "follow-up"]
}
```

## Refund Limits

Phase 2 adds configurable limits to prevent excessive or accidental refunds.

### Configuration

Set limits via environment variables:

```bash
# Maximum percentage of order total (0-100)
REFUND_MAX_PERCENTAGE=100

# Maximum dollar amount per refund
REFUND_MAX_AMOUNT=500

# Maximum total refund amount per day
REFUND_DAILY_MAX_AMOUNT=5000

# Maximum number of refunds per day
REFUND_DAILY_MAX_COUNT=100
```

### How It Works

When an agent confirms a refund action, the system:

1. **Percentage Check** - Validates refund doesn't exceed `REFUND_MAX_PERCENTAGE` of order total
2. **Amount Check** - Validates refund doesn't exceed `REFUND_MAX_AMOUNT`
3. **Daily Amount Check** - Validates total refunds today + this refund ≤ `REFUND_DAILY_MAX_AMOUNT`
4. **Daily Count Check** - Validates refund count today < `REFUND_DAILY_MAX_COUNT`

If any check fails, the refund is blocked with a clear error message explaining the limit and current usage.

**Example error messages:**
- "Refund of 75.0% exceeds maximum allowed percentage of 50.0%."
- "Refund amount of $600.00 exceeds maximum allowed amount of $500.00 per refund."
- "This refund would bring today's total to $5,200.00, exceeding the daily limit of $5,000.00. Current daily total: $4,800.00."
- "This would be refund #51 today, exceeding the daily limit of 50 refunds."

### Applying to Store Credit

Refunds to store credit (gift cards) also count against refund limits, since they represent the same financial impact.

## Approval Modes

Control how AI proposals are handled.

### Mode: `approve_first` (Default)

**Behavior:**
- AI drafts replies and proposes actions
- Human agent must approve before anything executes
- No shop changes or customer messages sent without approval

**Configuration:**
```bash
APPROVAL_MODE=approve_first
```

This is the existing Phase 1 behavior and remains the default for safety.

### Mode: `draft_only`

**Behavior:**
- AI drafts replies and proposes actions
- Agents can review and edit
- Nothing executes automatically
- Agents manually send replies and execute actions

**Configuration:**
```bash
APPROVAL_MODE=draft_only
```

Use this mode when you want the AI to assist but prefer full manual control.

### Mode: `auto_with_restrictions`

**Behavior:**
- AI can auto-propose actions only for specified labels/topics
- Other topics still require approval
- Useful for high-confidence, low-risk scenarios

**Configuration:**
```bash
APPROVAL_MODE=auto_with_restrictions
APPROVAL_ALLOWED_LABELS=where-is-my-order,tracking-request
```

With this config:
- Tickets labeled `where-is-my-order` or `tracking-request` can get auto-proposed actions
- All other tickets require approval

## Handover Rules

Define when tickets should automatically escalate to human management.

### Topic-Based Handover

Automatically escalate specific topics:

```bash
APPROVAL_HANDOVER_TOPICS=legal,compliance,fraud,chargeback
```

When a ticket is classified with one of these topics, it:
- Skips AI proposal
- Immediately escalates to `escalate_to_human`
- Assigns to an admin for review

### Customer-Requested Handoff

Allow customers to request human assistance:

```bash
APPROVAL_ALLOW_CUSTOMER_HANDOFF=true
```

When enabled:
- Customers can explicitly ask to speak with a human
- AI detects these requests ("speak to a manager", "talk to a person", etc.)
- Ticket escalates to `escalate_to_human`

## Per-Action Permissions

Each action can be individually enabled or disabled, and you can control whether it requires approval.

### Configuration Pattern

```bash
ACTION_PERMISSION_{ACTION_TYPE}_ENABLED=true|false
ACTION_PERMISSION_{ACTION_TYPE}_REQUIRES_APPROVAL=true|false
```

### Examples

**Disable partial refunds to store credit:**
```bash
ACTION_PERMISSION_REFUND_TO_STORE_CREDIT_ENABLED=false
```

**Allow order tagging without approval:**
```bash
ACTION_PERMISSION_TAG_ORDER_ENABLED=true
ACTION_PERMISSION_TAG_ORDER_REQUIRES_APPROVAL=false
```

**Require approval for address changes:**
```bash
ACTION_PERMISSION_CHANGE_SHIPPING_ADDRESS_ENABLED=true
ACTION_PERMISSION_CHANGE_SHIPPING_ADDRESS_REQUIRES_APPROVAL=true
```

## Safety & Human-in-the-Loop

Phase 2 maintains Phase 1's safety guarantees:

1. **No shop changes without approval** - Unless explicitly configured otherwise
2. **No customer messages without approval** - Agents review every draft
3. **Clear action descriptions** - Each action card shows what will happen
4. **Execution audit trail** - Every action logs who approved, when, and the result
5. **Refund limits** - Hard stops prevent excessive refunds
6. **Permission controls** - Disable risky actions per workspace

## Testing

Phase 2 includes comprehensive test coverage:

- **Action Permissions Tests** - `lib/__tests__/action-permissions.test.ts`
- **Refund Validation Tests** - `lib/__tests__/refund-validation.test.ts`
- **Extended Actions Tests** - `lib/shopify/__tests__/extended-actions.test.ts`

Run tests:
```bash
npm test
```

## Migration

Phase 2 requires a database migration to add new action types:

```bash
npm run db:migrate
```

This adds the new action type enum values to the `action_type` PostgreSQL enum.

## Configuration Summary

**Core Settings:**
- `APPROVAL_MODE` - How AI proposals are handled
- `REFUND_MAX_PERCENTAGE` - Max refund as % of order total
- `REFUND_MAX_AMOUNT` - Max $ per refund
- `REFUND_DAILY_MAX_AMOUNT` - Max $ refunds per day
- `REFUND_DAILY_MAX_COUNT` - Max refund count per day
- `APPROVAL_ALLOWED_LABELS` - Labels that allow auto-proposal
- `APPROVAL_HANDOVER_TOPICS` - Topics that escalate to human
- `APPROVAL_ALLOW_CUSTOMER_HANDOFF` - Customer can request human

**Per-Action Settings:**
- `ACTION_PERMISSION_{ACTION}_ENABLED` - Enable/disable action
- `ACTION_PERMISSION_{ACTION}_REQUIRES_APPROVAL` - Require approval

See `.env.example` for full configuration options.

## What's Next

Phase 3+ will add:
- Multi-channel support (chat, SMS, social)
- Advanced analytics and reporting
- Workflow automations
- Custom action templates
- Bulk operations
- And more!
