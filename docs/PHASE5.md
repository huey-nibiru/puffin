# Phase 5: Subscription Actions

Phase 5 adds comprehensive subscription management capabilities to the puffin support desk, with provider abstractions for Recharge, Loop, Skio, and other subscription platforms.

## Overview

### What's New

1. **Multi-Provider Support** - Unified interface for Recharge, Loop, Skio, Appstle, Stay AI, and Kaching
2. **Subscription Context** - Automatic subscription detection and display on tickets
3. **Subscription Actions** - Cancel, pause, resume, skip, delay, swap items, and apply discounts
4. **Approval Flow** - All subscription actions go through the existing Phase 2 approval system
5. **Permissions & Limits** - Granular control over which actions are enabled and daily limits
6. **Provider Abstraction** - Clean interface that makes adding new providers straightforward
7. **Fake Provider** - Full testing support without real API credentials

### Architecture

```
┌─────────────────────────────────────────────────────────┐
│              Subscription Registry                       │
│    (Manages all configured providers)                    │
└─────────────────────────────────────────────────────────┘
                           │
       ┌───────────────────┼───────────────────┐
       │                   │                   │
  ┌────▼────┐    ┌────────▼────────┐    ┌────▼────┐
  │Recharge │    │      Loop        │    │  Skio   │
  │Provider │    │    Provider      │    │Provider │
  └─────────┘    └──────────────────┘    └─────────┘
       │                   │                   │
       └───────────────────┼───────────────────┘
                           │
                    ISubscriptionProvider
                  (Common Interface)
```

## Configuration

### Environment Variables

```bash
# Testing mode (uses fake providers, no real API calls)
USE_FAKE_SUBSCRIPTIONS=true

# Recharge
RECHARGE_API_KEY=your_recharge_api_key
# or
RECHARGE_API_TOKEN=your_recharge_api_token

# Loop
LOOP_API_KEY=your_loop_api_key

# Skio
SKIO_API_KEY=your_skio_api_key

# Subscription action permissions
SUBSCRIPTION_REQUIRE_APPROVAL=true  # Require approval for all actions (default: true)
SUBSCRIPTION_ENABLED_ACTIONS=cancel,pause,resume,skip_next,delay_next,swap_items,apply_discount

# Daily limits
SUBSCRIPTION_DAILY_MAX_CANCELLATIONS=50  # Max cancellations per day (default: unlimited)
SUBSCRIPTION_DAILY_MAX_PAUSES=100        # Max pauses per day (default: unlimited)
```

### JSON Configuration

Alternatively, store settings as JSON via `integrationEnvValue`:

```json
{
  "requireApproval": true,
  "enabledActions": ["cancel", "pause", "resume", "skip_next", "delay_next", "apply_discount"],
  "dailyMaxCancellations": 50,
  "dailyMaxPauses": 100
}
```

Store as `SUBSCRIPTION_ACTION_LIMITS` in your workspace settings.

## Supported Providers

### Recharge

**Configuration:**
```bash
RECHARGE_API_KEY=sk_xxx
```

**Supported Actions:**
- ✅ Cancel subscription
- ✅ Pause subscription (1-3 months)
- ✅ Resume/reactivate subscription
- ✅ Skip next order
- ✅ Delay next order
- ❌ Swap items (not supported by Recharge API)
- ✅ Apply retention discount

**API:** Recharge v2021-11

### Loop

**Configuration:**
```bash
LOOP_API_KEY=your_loop_api_key
```

**Supported Actions:**
- ✅ Cancel subscription
- ✅ Pause subscription
- ✅ Resume subscription
- ✅ Skip next order
- ✅ Delay next order
- ✅ Swap items
- ✅ Apply discount

**API:** Loop Returns API v1

### Skio

**Configuration:**
```bash
SKIO_API_KEY=your_skio_api_key
```

**Supported Actions:**
- ✅ Cancel subscription
- ✅ Pause subscription
- ✅ Resume subscription
- ✅ Skip next order
- ✅ Delay next order
- ✅ Swap items
- ✅ Apply discount

**API:** Skio API v1

### Appstle, Stay AI, Kaching

**Status:** Stubbed via fake provider interface.

These providers follow the same interface pattern and can be implemented by:
1. Creating a provider class in `lib/subscriptions/providers/`
2. Implementing the `ISubscriptionProvider` interface
3. Adding the provider to `lib/subscriptions/registry.ts`

The interface and approval flow are already in place.

## Subscription Actions

### 1. Cancel Subscription

Permanently cancel a subscription.

**Parameters:**
- `subscriptionId` - Subscription ID
- `reason` - Optional cancellation reason

**Example:**
```typescript
const result = await provider.cancel({
  subscriptionId: "sub_123",
  reason: "Customer requested cancellation",
});
```

**Requires Approval:** Yes (by default)

### 2. Pause Subscription

Temporarily pause a subscription for 1-3 months.

**Parameters:**
- `subscriptionId` - Subscription ID
- `months` - How many months to pause (1, 2, or 3)

**Example:**
```typescript
const result = await provider.pause({
  subscriptionId: "sub_123",
  months: 2,
});
```

**Requires Approval:** Yes (by default)

### 3. Resume Subscription

Reactivate a cancelled or paused subscription.

**Parameters:**
- `subscriptionId` - Subscription ID

**Example:**
```typescript
const result = await provider.resume({
  subscriptionId: "sub_123",
});
```

**Requires Approval:** Yes (by default)

### 4. Skip Next Order

Skip the next scheduled order without cancelling the subscription.

**Parameters:**
- `subscriptionId` - Subscription ID

**Example:**
```typescript
const result = await provider.skipNext({
  subscriptionId: "sub_123",
});
```

**Requires Approval:** Yes (by default)

### 5. Delay Next Order

Postpone the next order by a specified number of days.

**Parameters:**
- `subscriptionId` - Subscription ID
- `delayDays` - Number of days to delay

**Example:**
```typescript
const result = await provider.delayNext({
  subscriptionId: "sub_123",
  delayDays: 7,
});
```

**Requires Approval:** Yes (by default)

### 6. Swap Items

Replace the product/variant in a subscription (if supported by provider).

**Parameters:**
- `subscriptionId` - Subscription ID
- `oldVariantId` - Current variant ID
- `newVariantId` - New variant ID to swap in

**Example:**
```typescript
const result = await provider.swapItems({
  subscriptionId: "sub_123",
  oldVariantId: "var_old",
  newVariantId: "var_new",
});
```

**Requires Approval:** Yes (by default)

**Note:** Not all providers support item swapping. Check provider capabilities first.

### 7. Apply Discount

Apply a retention discount to keep a customer subscribed.

**Parameters:**
- `subscriptionId` - Subscription ID
- `discountCode` - Discount code to apply
- `discountPercentage` - Discount percentage (optional, default 10%)
- `orderCount` - Number of orders to apply discount (optional, null = forever)

**Example:**
```typescript
const result = await provider.applyDiscount({
  subscriptionId: "sub_123",
  discountCode: "SAVE20",
  discountPercentage: 20,
  orderCount: 3,
});
```

**Requires Approval:** Yes (by default)

## Subscription Context on Tickets

When a ticket is opened, the system automatically:

1. **Finds Customer Email** - Extracts email from the ticket
2. **Searches Providers** - Queries all configured subscription providers
3. **Displays Subscriptions** - Shows active/cancelled subscriptions in the ticket panel

**Subscription Display Includes:**
- Plan name (product + variant)
- Status (active, paused, cancelled, expired)
- Next charge date
- Billing frequency
- Price
- Provider badge (Recharge, Loop, Skio)

## Approval Flow

Subscription actions follow the same approval workflow as Phase 2 Shopify actions:

1. **AI Proposes Action** - During triage, AI can propose subscription actions
2. **Agent Reviews** - Human agent sees the action card with details
3. **Agent Approves/Rejects** - Clicking approve executes the action
4. **Action Executes** - System calls the provider API
5. **Result Recorded** - Outcome logged to ticket remarks and action history

**Approval Requirements:**
- All subscription actions require approval by default
- Can be configured per action via `SUBSCRIPTION_ENABLED_ACTIONS`
- Daily limits prevent excessive cancellations/pauses

## Permissions & Limits

### Action Permissions

Control which actions are available:

```bash
# Enable only specific actions
SUBSCRIPTION_ENABLED_ACTIONS=cancel,pause,resume

# This disables: skip_next, delay_next, swap_items, apply_discount
```

### Daily Limits

Prevent excessive operations:

```bash
# Limit cancellations
SUBSCRIPTION_DAILY_MAX_CANCELLATIONS=20

# Limit pauses
SUBSCRIPTION_DAILY_MAX_PAUSES=50
```

When a limit is reached, the action is blocked with a clear error message:

> "Daily cancellation limit of 20 reached. Current count: 20."

### Validation

Before executing any action, the system:

1. ✅ Checks if action is enabled
2. ✅ Validates action is within daily limits
3. ✅ Confirms provider supports the action
4. ✅ Verifies subscription belongs to customer

## Provider Interface

Adding a new provider is straightforward. Implement `ISubscriptionProvider`:

```typescript
export interface ISubscriptionProvider {
  readonly provider: SubscriptionProvider;
  readonly name: string;
  
  isConfigured(): Promise<boolean>;
  findByEmail(email: string): Promise<Subscription[]>;
  getSubscription(subscriptionId: string): Promise<Subscription | null>;
  supportsAction(action: SubscriptionAction): boolean;
  
  cancel(request: CancelSubscriptionRequest): Promise<SubscriptionActionResult>;
  pause(request: PauseSubscriptionRequest): Promise<SubscriptionActionResult>;
  resume(request: ResumeSubscriptionRequest): Promise<SubscriptionActionResult>;
  skipNext(request: SkipNextOrderRequest): Promise<SubscriptionActionResult>;
  delayNext(request: DelayNextOrderRequest): Promise<SubscriptionActionResult>;
  swapItems(request: SwapItemsRequest): Promise<SubscriptionActionResult>;
  applyDiscount(request: ApplyDiscountRequest): Promise<SubscriptionActionResult>;
}
```

**Example Provider:**

```typescript
import type { ISubscriptionProvider } from "@/lib/subscriptions/types";

export class NewProvider implements ISubscriptionProvider {
  readonly provider = "newprovider" as const;
  readonly name = "NewProvider";

  async isConfigured(): Promise<boolean> {
    return Boolean(await getApiKey());
  }

  async findByEmail(email: string): Promise<Subscription[]> {
    // Call provider API to search by email
    // Transform results to common Subscription format
  }

  supportsAction(action: SubscriptionAction): boolean {
    // Return which actions this provider supports
  }

  async cancel(request: CancelSubscriptionRequest): Promise<SubscriptionActionResult> {
    // Call provider's cancellation endpoint
    // Return standardized result
  }

  // ... implement other methods
}
```

## Testing

### Fake Provider

Use the fake provider for testing without real credentials:

```bash
USE_FAKE_SUBSCRIPTIONS=true
```

**Features:**
- Deterministic behavior
- No external API calls
- Supports all actions
- Full subscription lifecycle

**Creating Test Subscriptions:**

```typescript
import { createFakeSubscription, clearFakeSubscriptions } from "@/lib/subscriptions/fake-provider";

// Create a subscription
const sub = createFakeSubscription("customer@example.com", {
  productTitle: "Coffee Subscription",
  price: 29.99,
  status: "active",
});

// Clear all test subscriptions
clearFakeSubscriptions();
```

### Unit Tests

Run tests:

```bash
npm test lib/subscriptions
```

**Test Coverage:**
- ✅ Fake provider actions
- ✅ Permissions and limits
- ✅ Provider registry
- ✅ Action validation
- ✅ Multi-provider scenarios

### Integration Tests

```typescript
import { findAllSubscriptions } from "@/lib/subscriptions/registry";

// Find subscriptions across all providers
const subs = await findAllSubscriptions("customer@example.com");

// Execute an action
const provider = await getSubscriptionProvider("recharge");
const result = await provider.cancel({
  subscriptionId: "sub_123",
  reason: "Test cancellation",
});

expect(result.success).toBe(true);
expect(result.subscription.status).toBe("cancelled");
```

## Multi-Channel Support

Subscription actions work seamlessly across all channels from Phase 4:

- ✅ Email
- ✅ Live Chat
- ✅ WhatsApp
- ✅ Instagram DM
- ✅ Facebook Messenger

Subscription context is attached to the **customer**, not the channel, so:

1. Customer messages from any channel
2. System finds subscriptions by email
3. Agent can manage subscriptions
4. Reply routes back through the original channel

**Example:** Customer contacts via WhatsApp about their subscription. Agent cancels their Recharge subscription. Confirmation message is sent back via WhatsApp.

## AI Integration

The AI can propose subscription actions during triage:

**Example Proposal:**

> **Issue:** Customer wants to cancel subscription  
> **Action:** Cancel subscription  
> **Plan:** Coffee Subscription - Medium Roast  
> **Status:** Active  
> **Next Charge:** January 15, 2024  
> **Reason:** Customer requested cancellation

**Agent Review:**

The agent sees:
- Full subscription details
- Proposed action and reason
- Approve/Reject buttons

On approval:
- System executes cancellation via provider API
- Ticket remark added
- Reply draft updated
- Customer notified

## Error Handling

Subscription operations can fail for various reasons:

**Common Errors:**

1. **Provider Not Configured**
   > "RECHARGE_API_KEY must be set to use Recharge subscriptions."

2. **Subscription Not Found**
   > "This subscription could not be loaded."

3. **Invalid State Transition**
   > "This subscription is cancelled, so it can't be paused."

4. **Daily Limit Reached**
   > "Daily cancellation limit of 20 reached. Current count: 20."

5. **Action Not Supported**
   > "Recharge does not support swap_items."

6. **API Error**
   > "Recharge is temporarily unavailable. Try again in a moment."

All errors are:
- Logged to console with provider context
- Displayed to agent with actionable message
- Recorded in action history with failure reason

## Migration

Phase 5 is fully backward compatible:

- ✅ Existing Recharge integration continues to work
- ✅ No database schema changes required
- ✅ Existing `manage_subscription` action type reused
- ✅ No breaking changes to existing code

**To Upgrade:**

1. Update environment variables to use new provider keys
2. Test with `USE_FAKE_SUBSCRIPTIONS=true`
3. Configure additional providers (Loop, Skio) if needed
4. Set subscription limits and permissions
5. Train agents on new subscription actions

## Future Enhancements

### Not Included in Phase 5

Planned for future phases:

1. **Bulk Subscription Operations** - Manage multiple subscriptions at once
2. **Subscription Analytics** - Churn rates, pause reasons, retention metrics
3. **Automated Retention Offers** - AI-suggested discounts based on customer value
4. **Subscription Swapping UI** - Visual product/variant selector
5. **Custom Pause Durations** - Beyond 1-3 months
6. **Scheduled Cancellations** - Cancel at end of billing period
7. **Subscription Webhooks** - React to subscription events from providers
8. **More Providers** - Bold Subscriptions, Yotpo, etc.

## Troubleshooting

### Subscriptions Not Loading

1. **Check provider configuration** - Verify API keys are set
2. **Test with fake provider** - Set `USE_FAKE_SUBSCRIPTIONS=true`
3. **Check customer email** - Subscription lookup requires valid email
4. **Review provider logs** - Check console for API errors

### Actions Failing

1. **Verify action is enabled** - Check `SUBSCRIPTION_ENABLED_ACTIONS`
2. **Check daily limits** - Review `SUBSCRIPTION_DAILY_MAX_*` settings
3. **Confirm provider support** - Not all providers support all actions
4. **Check subscription state** - Some actions require specific statuses

### Wrong Provider Results

1. **Confirm provider is configured** - API key must be valid
2. **Test provider separately** - Use provider's test endpoints
3. **Check email matching** - Provider emails must match ticket email exactly

## Summary

Phase 5 delivers comprehensive subscription management:

- **Multi-provider support** for Recharge, Loop, Skio, and more
- **7 subscription actions** with approval flow and limits
- **Provider abstraction** makes adding new platforms easy
- **Fake provider** enables testing without credentials
- **Multi-channel** subscription context works across all Phase 4 channels
- **Full test coverage** with unit and integration tests
- **Backward compatible** with existing Recharge integration

All subscription actions integrate seamlessly with:
- Phase 1 AI features (summaries, translations, labels)
- Phase 2 approval flow and permissions
- Phase 3 automations and macros
- Phase 4 multi-channel messaging

## Configuration Summary

**Required:**
- At least one provider API key (Recharge, Loop, or Skio)

**Optional:**
- `SUBSCRIPTION_REQUIRE_APPROVAL` - Require approval for actions (default: true)
- `SUBSCRIPTION_ENABLED_ACTIONS` - Comma-separated list of enabled actions
- `SUBSCRIPTION_DAILY_MAX_CANCELLATIONS` - Max cancellations per day
- `SUBSCRIPTION_DAILY_MAX_PAUSES` - Max pauses per day
- `USE_FAKE_SUBSCRIPTIONS` - Use fake providers for testing

**Provider Keys:**
- `RECHARGE_API_KEY` or `RECHARGE_API_TOKEN`
- `LOOP_API_KEY`
- `SKIO_API_KEY`
