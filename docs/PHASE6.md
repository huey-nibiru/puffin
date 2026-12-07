# Phase 6: Customer Self-Serve Portal and Returns

Phase 6 adds a branded customer portal where customers can manage their orders and request returns without opening a support ticket, following the same patterns as Commslayer's customer portal.

## Overview

### What's New

1. **Customer Portal** - Branded portal accessible from the shop
2. **Magic Link Authentication** - Email + order number for secure access
3. **Self-Serve Order Management** - Change address, swap products, cancel orders (before shipping)
4. **Returns Flow** - Customer-initiated returns with agent review
5. **Policy Enforcement** - Reuses Phase 2 approval patterns and refund limits
6. **Help/FAQ Surface** - Stub for knowledge base content
7. **Agent UI Integration** - Returns appear in agent inbox for review

### Architecture

```
┌─────────────────────────────────────────────────────────┐
│              Customer Portal (/portal)                   │
│   Login → Order Lookup → Self-Serve Actions → Returns   │
└─────────────────────────────────────────────────────────┘
                           │
       ┌───────────────────┼───────────────────┐
       │                   │                   │
  ┌────▼────┐    ┌────────▼────────┐    ┌────▼────┐
  │  Auth   │    │  Self-Serve     │    │ Returns │
  │ (Magic  │    │   Actions       │    │  Flow   │
  │  Link)  │    │ (Phase 2 Policy)│    │         │
  └─────────┘    └──────────────────┘    └─────────┘
       │                   │                   │
       └───────────────────┼───────────────────┘
                           │
                    Agent Inbox
              (Review & Approve Returns)
```

## Configuration

### Environment Variables

```bash
# Portal is enabled by default if the app is running

# Control self-serve action permissions (reuses Phase 2 config)
ACTION_PERMISSION_CHANGE_SHIPPING_ADDRESS_ENABLED=true
ACTION_PERMISSION_CANCEL_ORDER_ENABLED=true
ACTION_PERMISSION_CANCEL_ORDER_REQUIRES_APPROVAL=false

# Refund limits (from Phase 2) apply to returns
REFUND_MAX_PERCENTAGE=100
REFUND_MAX_AMOUNT=500
REFUND_DAILY_MAX_AMOUNT=5000
REFUND_DAILY_MAX_COUNT=100

# Session expiration (default: 24 hours)
PORTAL_SESSION_EXPIRY_HOURS=24
```

### Portal Access

The customer portal is available at:
- `https://yourdomain.com/portal` - Login page
- `https://yourdomain.com/portal/orders` - Order management
- `https://yourdomain.com/portal/returns` - Returns flow
- `https://yourdomain.com/portal/help` - Help & FAQ

## Features

### 1. Magic Link Authentication

Customers authenticate using email + order number:

**How it works:**
1. Customer enters email and order number
2. System verifies the order exists and email matches
3. Magic link session is created (24-hour expiration)
4. Customer gains access to their order(s)

**Security:**
- Sessions expire after 24 hours (configurable)
- Each session is scoped to a specific order
- Tokens are cryptographically signed
- No passwords required

**API:**
```bash
POST /api/portal/auth
{
  "email": "customer@example.com",
  "orderNumber": "#1234"
}
```

**Future Enhancement:**
In production, send magic link via email instead of returning the token directly.

### 2. Self-Serve Order Management

Customers can modify orders **before they ship**:

#### Change Shipping Address

Update delivery address if the order hasn't shipped yet.

**Eligibility:**
- Order not shipped
- Order not cancelled

**Execution:**
- Instant update via Shopify API
- No approval required

#### Swap Products/Variants

Request to change a product or variant in the order.

**Eligibility:**
- Order not shipped
- Order not cancelled

**Execution:**
- Creates a support ticket for agent review
- Agent processes the swap via Order Edit API

#### Cancel Order

Cancel the order and receive a full refund.

**Eligibility:**
- Order not shipped
- Order not cancelled
- Cancellation is enabled (Phase 2 config)

**Execution:**
- If `REQUIRES_APPROVAL=false`: Instant cancellation
- If `REQUIRES_APPROVAL=true`: Creates ticket for agent review
- Respects Phase 2 refund limits

### 3. Returns Flow

Comprehensive returns management for customers and agents.

#### Customer Side

**Step 1: Request Return**
- Select items to return
- Choose quantity per item
- Select return reason (wrong_item, defective, not_as_described, changed_mind, size_fit, other)
- Add optional notes

**Step 2: Receive Return Number**
- Unique return number (e.g., `RET-ABC123`)
- Track status through portal

**Return Statuses:**
- `pending` - Awaiting agent review
- `approved` - Agent approved, awaiting items
- `rejected` - Agent denied the return
- `received` - Items received back
- `refunded` - Refund processed
- `cancelled` - Return cancelled

#### Agent Side

**Review Returns:**
- Returns appear in agent inbox with status `pending`
- View return details, items, reason, and customer notes
- Approve or reject with notes

**Process Returns:**
1. **Approve** - Customer ships items back
2. **Mark as Received** - Items arrive at warehouse
3. **Issue Refund** - Create refund action (Phase 2 integration)
   - Respects refund limits
   - Requires approval if configured
   - Links refund action to return

**Reject Returns:**
- Agent can reject with reason
- Customer sees rejection status and reason

### 4. Policy Enforcement

Returns and self-serve actions integrate with existing policies:

**Phase 2 Approval Flow:**
- Self-serve actions check `ACTION_PERMISSION_{ACTION}_REQUIRES_APPROVAL`
- Returns refunds check `REFUND_MAX_PERCENTAGE`, `REFUND_MAX_AMOUNT`, etc.
- If action requires approval, creates a ticket instead of executing directly

**Order Eligibility:**
- Orders that have shipped cannot be modified
- Cancelled orders cannot be modified
- Eligibility is checked before every action

### 5. Help & FAQ

Basic help surface at `/portal/help`:

**Current Content:**
- Track your order
- Return an item
- Change shipping address
- Contact support
- FAQ stub

**Future Enhancement:**
This is a stub that can be expanded with:
- Full knowledge base integration
- Product-specific help articles
- Video guides
- Live chat widget

## Database Schema

### Portal Sessions

Stores magic link sessions for customer authentication:

```sql
CREATE TABLE portal_sessions (
  id uuid PRIMARY KEY,
  workspace_id uuid REFERENCES workspaces,
  customer_email varchar(320),
  order_number varchar(64),
  order_id varchar(64),
  token uuid UNIQUE,
  expires_at timestamp,
  used_at timestamp,
  last_access_at timestamp,
  created_at timestamp
);
```

### Returns

Stores customer return requests:

```sql
CREATE TABLE returns (
  id uuid PRIMARY KEY,
  workspace_id uuid REFERENCES workspaces,
  return_number varchar(64) UNIQUE,
  customer_email varchar(320),
  order_id varchar(64),
  order_name varchar(64),
  status return_status,  -- pending, approved, rejected, received, refunded, cancelled
  reason return_reason,  -- wrong_item, defective, not_as_described, changed_mind, size_fit, other
  reason_note text,
  refund_amount numeric(10, 2),
  portal_session_id uuid REFERENCES portal_sessions,
  ticket_id uuid REFERENCES tickets,
  reviewed_by uuid REFERENCES users,
  reviewed_at timestamp,
  review_notes text,
  refund_action_id uuid REFERENCES actions,
  return_tracking_number varchar(255),
  return_carrier varchar(100),
  approved_at timestamp,
  received_at timestamp,
  refunded_at timestamp,
  created_at timestamp,
  updated_at timestamp
);
```

### Return Items

Line items being returned:

```sql
CREATE TABLE return_items (
  id uuid PRIMARY KEY,
  workspace_id uuid REFERENCES workspaces,
  return_id uuid REFERENCES returns,
  line_item_id varchar(255),
  variant_id varchar(255),
  product_title varchar(500),
  variant_title varchar(500),
  quantity integer,
  price numeric(10, 2),
  notes text,
  created_at timestamp
);
```

## API Routes

### Authentication

**POST /api/portal/auth**
- Create magic link session
- Request: `{ email, orderNumber }`
- Response: `{ success, token, magicLink }`

**GET /api/portal/auth?token=xxx**
- Verify magic link token
- Sets authentication cookie
- Response: `{ success, session }`

### Orders

**GET /api/portal/orders?orderId=xxx**
- Get order details and eligibility
- Response: `{ order, eligibility }`

### Actions

**POST /api/portal/actions**
- Execute self-serve action
- Request: `{ action, orderId, payload }`
- Response: `{ success, message, requiresApproval?, ticketId? }`

### Returns

**POST /api/portal/returns**
- Create return request
- Request: `{ orderId, orderName, items, reason, reasonNote }`
- Response: `{ success, returnId, returnNumber }`

**GET /api/portal/returns**
- Get customer's returns
- Response: `{ returns }`

**GET /api/portal/returns?returnId=xxx**
- Get specific return details
- Response: `{ return }`

## Testing

### Unit Tests

Run portal tests:

```bash
npm test lib/portal
```

**Test Coverage:**
- ✅ Portal authentication (magic link)
- ✅ Session verification
- ✅ Order eligibility checks
- ✅ Self-serve actions (change address, cancel, swap)
- ✅ Returns creation and management
- ✅ Policy enforcement
- ✅ Approval flow integration

### Integration Testing

**Test with Fake Shopify Data:**

```typescript
// No special setup needed - portal reads from Shopify API
// Use test mode if Shopify credentials are not available
```

**Test Magic Link Flow:**

```bash
# 1. Request magic link
curl -X POST http://localhost:3000/api/portal/auth \
  -H "Content-Type: application/json" \
  -d '{"email":"customer@example.com","orderNumber":"#1234"}'

# 2. Use returned token to verify
curl http://localhost:3000/api/portal/auth?token=xxx

# 3. Access portal with cookie set
curl http://localhost:3000/api/portal/orders?orderId=order-123 \
  --cookie "puffin_portal=xxx"
```

## Migration

Phase 6 requires a database migration:

```bash
npm run db:migrate
```

This adds:
- `portal_sessions` table
- `returns` table
- `return_items` table
- `return_status` enum
- `return_reason` enum

## Agent UI Integration

Returns appear in the agent interface alongside tickets:

**Returns List:**
- Filter by status (pending, approved, received, refunded)
- View return details, items, and customer
- Review and process returns

**Return Actions:**
- Approve return
- Reject return
- Mark as received
- Issue refund (links to Phase 2 refund flow)

**Future Enhancement:**
Add a dedicated "Returns" view in the agent sidebar.

## Security Considerations

1. **Session Expiration** - Sessions expire after 24 hours
2. **Order Verification** - Email must match order
3. **Signed Tokens** - Cryptographic signatures prevent tampering
4. **Rate Limiting** - Portal API should be rate-limited in production
5. **Email Delivery** - Magic links should be sent via email (not returned directly)

## Workflow Examples

### Customer Cancels Order

1. Customer logs in with email + order number
2. Portal shows order is eligible for cancellation
3. Customer clicks "Cancel order"
4. If no approval required:
   - Order cancelled instantly via Shopify
   - Customer sees confirmation
5. If approval required:
   - Ticket created for agent
   - Customer sees "pending review" message

### Customer Returns Item

1. Customer logs in and navigates to order
2. Customer clicks "Request a return"
3. Selects items to return (quantity per item)
4. Chooses reason and adds notes
5. Submits return request
6. System generates return number (e.g., `RET-ABC123`)
7. Agent reviews in inbox:
   - Approves → Customer ships items back
   - Rejects → Customer sees reason
8. Agent marks return as received when items arrive
9. Agent issues refund (Phase 2 flow, respects limits)
10. Return status updates to "refunded"

### Customer Changes Address

1. Customer logs in and navigates to order
2. Order is unshipped → address change available
3. Customer clicks "Change shipping address"
4. Enters new address
5. System updates Shopify order instantly
6. Customer sees confirmation

## Future Enhancements

### Not Included in Phase 6

Planned for future phases:

1. **Email Notifications** - Send magic links via email instead of returning token
2. **Return Labels** - Generate prepaid return labels via shipping carriers
3. **Return Tracking** - Track return shipments back to warehouse
4. **Partial Refunds** - Allow returns without full refund (restocking fees)
5. **Knowledge Base** - Full help article system
6. **Live Chat** - Embedded chat widget in portal (integrates with Phase 4 channels)
7. **Order History** - View all orders, not just one
8. **Subscription Management** - Self-serve subscription changes (integrates with Phase 5)

## Troubleshooting

### Portal Session Issues

**Problem:** "Invalid or expired token"

**Solutions:**
1. Check session hasn't expired (24 hours by default)
2. Verify `AUTH_SECRET` is set correctly
3. Check database for session record

### Self-Serve Actions Not Available

**Problem:** "Action not available"

**Solutions:**
1. Verify order hasn't shipped
2. Check order isn't cancelled
3. Verify action is enabled in Phase 2 config
4. Check Shopify fulfillment status

### Returns Not Creating

**Problem:** "Failed to create return"

**Solutions:**
1. Verify customer selected items
2. Check return reason is valid
3. Verify order belongs to customer
4. Check database connection

## Summary

Phase 6 delivers a complete customer self-serve experience:

- **Magic link authentication** - Secure, password-free access
- **Self-serve order management** - Change address, cancel, swap products
- **Returns flow** - Customer request → agent review → refund
- **Policy enforcement** - Integrates with Phase 2 approval and limits
- **Agent UI** - Returns appear in inbox for review
- **Help surface** - Stub for future knowledge base
- **Full test coverage** - Portal, self-serve, returns

All features integrate seamlessly with:
- Phase 1 AI features (summaries, translations, labels)
- Phase 2 approval flow and refund limits
- Phase 3 automations and macros
- Phase 4 multi-channel messaging
- Phase 5 subscription management

## Configuration Summary

**Required:**
- `AUTH_SECRET` - For signing portal sessions
- Shopify credentials - For order lookup and actions

**Optional:**
- `PORTAL_SESSION_EXPIRY_HOURS` - Session expiration (default: 24)
- Phase 2 action permissions - Control self-serve actions
- Phase 2 refund limits - Control return refunds

**URLs:**
- `/portal` - Portal login
- `/portal/orders` - Order management
- `/portal/returns` - Returns flow
- `/portal/help` - Help & FAQ
