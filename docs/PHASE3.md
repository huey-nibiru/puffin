# Phase 3: Helpdesk Basics

Phase 3 adds core helpdesk features: a unified inbox with advanced filtering, macros for reply templates, assignment rules for distributing work, and an automation rules engine.

## Overview

Phase 3 builds on Phases 1 and 2 by adding:

1. **Enhanced Unified Inbox** - Strengthened filtering by labels, channel, assignee, priority, and status
2. **Macros & Canned Replies** - Database-backed reply templates with variable support
3. **Assignment Rules** - Automatic ticket assignment with round-robin, label-based, and least-busy strategies
4. **Automation Rules** - Configurable rules engine for auto-labeling, prioritizing, and escalating tickets

## 1. Unified Inbox

The ticket queue now supports comprehensive filtering:

### Available Filters

- **Status**: Open, Closed, Snoozed, Spam, Trash
- **Assignee**: Me, Unassigned, or specific team members
- **Priority**: Low, Normal, High, Urgent
- **Category**: Damaged item, Refund request, WISMO, Missing item, General inquiry
- **Labels**: Filter by any applied labels (e.g., "vip-customer", "where-is-my-order")
- **Channel**: Email (with future support for chat, SMS, etc.)

### Views

Create custom saved views with any combination of filters:

```
Settings → (Views saved in sidebar)
```

Examples:
- "High Priority Unassigned" - status=open, priority=high, assigned=unassigned
- "My VIP Tickets" - assigned=me, label=vip-customer
- "Refund Requests" - category=refund_request, status=open

## 2. Macros & Canned Replies

### What are Macros?

Macros are saved reply templates that agents can quickly insert when composing ticket replies. They support variable replacement for personalization.

### Managing Macros

Navigate to **Settings → Macros** to create, edit, or delete macros.

#### Creating a Macro

1. Click "New Macro"
2. Fill in:
   - **Name**: Display name (e.g., "Order tracking")
   - **Tags**: Comma-separated tags for search (e.g., "wismo, shipping")
   - **Body**: The template text with variables

Example macro:

```
Name: Order tracking
Tags: wismo, shipping, tracking
Body:
Hi {{name}},

Your order {{order_number}} is on the way. You can track it here, 
and it should arrive within the delivery window shown on the tracking page.

Let me know if you need anything else.

Best,
Support
```

### Supported Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `{{name}}` | Customer name | "Alice" |
| `{{email}}` | Customer email | "alice@example.com" |
| `{{order_number}}` | Order number | "#1234" |
| `{{order_total}}` | Order total | "$49.99" |
| `{{tracking_url}}` | Tracking URL | "https://..." |

If a variable is missing (e.g., no customer name), it falls back gracefully:
- `{{name}}` → "there"
- Other missing variables stay as-is

### Using Macros

While composing a ticket reply:

1. Type in the macro search box
2. Filter by name, tags, or body content
3. Click a macro to insert it
4. Variables are automatically replaced with ticket context

## 3. Assignment Rules

Assignment rules automatically assign tickets to agents based on configurable strategies.

### Managing Assignment Rules

Navigate to **Settings → Assignment Rules**.

### Assignment Strategies

#### 1. Round Robin

Distributes tickets evenly among a list of agents in rotation.

**Configuration:**
```json
{
  "userIds": ["agent-1-id", "agent-2-id", "agent-3-id"]
}
```

**How it works:**
- First ticket → Agent 1
- Second ticket → Agent 2
- Third ticket → Agent 3
- Fourth ticket → Agent 1 (cycle repeats)

#### 2. Label-Based Assignment

Assigns tickets to specific agents based on labels.

**Configuration:**
```json
{
  "mappings": [
    { "label": "refund-request", "userId": "billing-specialist-id" },
    { "label": "technical-issue", "userId": "tech-support-id" },
    { "label": "vip-customer", "userId": "senior-agent-id" }
  ]
}
```

**How it works:**
- Checks ticket labels against mappings
- Assigns to the first matching agent
- Falls through to next rule if no match

#### 3. Least Busy

Assigns tickets to the agent with the fewest open tickets.

**Configuration:**
```json
{
  "userIds": ["agent-1-id", "agent-2-id", "agent-3-id"]
}
```

**How it works:**
- Checks open claimed count for each agent
- Assigns to agent with minimum open tickets
- Balances workload automatically

#### 4. Manual Only

Disables auto-assignment; all tickets must be claimed manually.

### Creating an Assignment Rule

1. Click "New Rule"
2. Fill in:
   - **Name**: Rule name
   - **Enabled**: Whether rule is active
   - **Strategy**: Assignment method
   - **Priority**: Execution order (lower runs first)
   - **Config**: Strategy-specific settings

**Example:**

```
Name: Balance team workload
Enabled: Yes
Strategy: Least Busy
Priority: 100
Config:
{
  "userIds": ["agent-a", "agent-b", "agent-c"]
}
```

### Rule Execution

- Rules run when a ticket is created
- Rules execute in priority order (lowest first)
- First successful assignment wins
- Tickets already assigned are skipped

## 4. Automation Rules

Automation rules automatically take actions on tickets when conditions match.

### Managing Automation Rules

Navigate to **Settings → Automation rules**.

### Rule Structure

Each rule has:
- **Trigger Event**: When to check the rule (ticket_created, ticket_updated, message_received)
- **Conditions**: What must be true for the rule to fire
- **Condition Mode**: ALL (every condition must match) or ANY (at least one must match)
- **Actions**: What to do when conditions match

### Available Conditions

| Condition | Description | Example |
|-----------|-------------|---------|
| `message_contains` | Message body contains text | "refund" |
| `message_matches_regex` | Message matches regex | `/urgent\|asap/i` |
| `label_is` | Ticket has label | "vip-customer" |
| `label_is_not` | Ticket doesn't have label | "resolved" |
| `channel_is` | Ticket came from channel | "email" |
| `customer_email_is` | Exact email match | "ceo@bigcorp.com" |
| `customer_email_contains` | Email contains text | "@bigcorp.com" |
| `customer_email_matches_regex` | Email matches regex | `/.*@vip\.com$/` |
| `priority_is` | Ticket priority equals | "high" |
| `status_is` | Ticket status equals | "open" |
| `assigned_to` | Assigned to user | user-id or "unassigned" |

### Available Actions

| Action | Description | Example |
|--------|-------------|---------|
| `add_label` | Add a label | "urgent" |
| `remove_label` | Remove a label | "needs-review" |
| `set_priority` | Change priority | "high" |
| `set_status` | Change status | "open" |
| `assign_to` | Assign to user | user-id |
| `escalate_to_human` | Mark for escalation | Sets high priority + adds "escalated" label |
| `send_notification` | Send notification | (placeholder) |

### Creating an Automation Rule

1. Click "New Rule"
2. Fill in:
   - **Name**: Rule name
   - **Description**: What this rule does
   - **Enabled**: Whether rule is active
   - **Trigger Event**: When to check
   - **Condition Mode**: ALL or ANY
   - **Conditions**: Array of conditions
   - **Actions**: Array of actions
   - **Priority**: Execution order

**Example:**

```json
{
  "name": "Auto-escalate VIP refunds",
  "description": "Escalate high-value refund requests from VIP customers",
  "enabled": true,
  "triggerEvent": "ticket_created",
  "conditionMode": "all",
  "conditions": [
    { "type": "message_contains", "value": "refund" },
    { "type": "label_is", "value": "vip-customer" }
  ],
  "actions": [
    { "type": "set_priority", "value": "high" },
    { "type": "add_label", "value": "escalated" },
    { "type": "assign_to", "value": "senior-agent-id" }
  ],
  "priority": 10
}
```

This rule:
- Triggers when a ticket is created
- Checks if message contains "refund" AND ticket has "vip-customer" label
- If both match: sets priority to high, adds "escalated" label, assigns to senior agent

### Common Automation Patterns

#### 1. Auto-label by content

```json
{
  "name": "Label refund requests",
  "triggerEvent": "ticket_created",
  "conditionMode": "any",
  "conditions": [
    { "type": "message_contains", "value": "refund" },
    { "type": "message_contains", "value": "money back" }
  ],
  "actions": [
    { "type": "add_label", "value": "refund-request" }
  ]
}
```

#### 2. Prioritize urgent messages

```json
{
  "name": "Urgent keywords → High priority",
  "triggerEvent": "ticket_created",
  "conditionMode": "any",
  "conditions": [
    { "type": "message_contains", "value": "urgent" },
    { "type": "message_contains", "value": "asap" },
    { "type": "message_contains", "value": "emergency" }
  ],
  "actions": [
    { "type": "set_priority", "value": "high" }
  ]
}
```

#### 3. VIP customer handling

```json
{
  "name": "Flag VIP customers",
  "triggerEvent": "ticket_created",
  "conditionMode": "any",
  "conditions": [
    { "type": "customer_email_contains", "value": "@enterprise.com" },
    { "type": "customer_email_contains", "value": "@bigcorp.com" }
  ],
  "actions": [
    { "type": "add_label", "value": "vip-customer" },
    { "type": "set_priority", "value": "high" }
  ]
}
```

#### 4. Auto-assign by topic

```json
{
  "name": "Billing issues to billing team",
  "triggerEvent": "ticket_created",
  "conditionMode": "any",
  "conditions": [
    { "type": "label_is", "value": "refund-request" },
    { "type": "label_is", "value": "charge-dispute" }
  ],
  "actions": [
    { "type": "assign_to", "value": "billing-specialist-id" }
  ]
}
```

## Configuration

Phase 3 features work automatically once configured via the Settings pages. No environment variables required.

### Database Migration

Phase 3 adds three new tables. Run the migration:

```bash
# Apply Phase 3 migration
npx drizzle-kit push

# Or manually:
psql $DATABASE_URL < drizzle/0019_phase3_helpdesk_basics.sql
```

This adds:
- `macros` table
- `automation_rules` table
- `assignment_rules` table

## Integration Points

### 1. Ticket Creation Flow

When a ticket is created:

1. **Classify & Promote** (Phase 1)
   - AI detects language, generates labels, creates draft reply
   
2. **Apply Automation Rules** (Phase 3)
   - Run rules with trigger `ticket_created`
   - Add/remove labels, set priority, assign
   
3. **Auto-Assign** (Phase 3)
   - If still unassigned, check assignment rules
   - Assign based on round-robin, labels, or workload

### 2. Reply Composition Flow

When an agent composes a reply:

1. **Load Macros** (Phase 3)
   - Fetch workspace macros from database
   - Display in searchable macro picker
   
2. **Insert & Replace Variables** (Phase 3)
   - Agent selects macro
   - Variables replaced with ticket context
   - Agent can edit before sending

### 3. Ticket Update Flow

When a ticket is updated (new message, status change):

1. **Apply Automation Rules** (Phase 3)
   - Run rules with trigger `ticket_updated` or `message_received`
   - Conditions check new state
   - Actions execute if matched

## Testing

Phase 3 includes comprehensive test coverage:

### Macro Tests

```bash
npm test -- lib/__tests__/macros.test.ts
```

Tests:
- Variable replacement
- Fallback handling
- Multiple variables
- Missing context

### Automation Tests

```bash
npm test -- lib/__tests__/automation-rules.test.ts
```

Tests:
- Condition evaluation
- Action execution
- Rule priority
- Trigger events

### Integration Tests

The automation and assignment flows are tested through the existing ticket creation tests, which now include the new Phase 3 logic.

## Performance Considerations

### Automation Rules

- Rules execute asynchronously after ticket creation
- Errors don't block ticket promotion
- Rules sorted by priority for predictable execution
- Conditions short-circuit when possible

### Assignment Rules

- Assignment happens after automation rules
- Round-robin tracks last assigned user
- Least-busy queries agent workload
- Failed assignments are logged but don't block ticket

### Macros

- Macros loaded on-demand during reply composition
- Variable replacement is in-memory, no DB queries
- Large macro libraries still perform well (tested with 100+ macros)

## Migration Path

Phase 3 is fully backward compatible:

1. **Run migration** to add new tables
2. **Existing features continue to work** - tickets, replies, actions
3. **Gradually adopt** new features:
   - Start with a few macros
   - Add simple automation rules
   - Configure assignment after team training

## What's NOT Included (Future Phases)

- **Multi-channel inbox** - SMS, chat, social media (Phase 4+)
- **Advanced scheduling** - SLA tracking, business hours (Phase 4+)
- **Macro folders/categories** - Organization for large macro libraries
- **Workflow templates** - Pre-built automation rule sets
- **Conditional macros** - Macros that adapt based on ticket context
- **Bulk actions** - Apply automation rules retroactively
- **Rule analytics** - Track rule execution and effectiveness

## Troubleshooting

### Macros not appearing

- Check workspace context is set correctly
- Ensure macros are created in the current workspace
- Verify user has access (macros are workspace-scoped)

### Automation rules not firing

- Confirm rule is enabled
- Check trigger event matches ticket lifecycle
- Verify conditions are correctly configured
- Look for errors in server logs

### Assignment not working

- Ensure at least one assignment rule is enabled
- Check user IDs in config are valid
- Verify agents are active (status != revoked)
- For round-robin, ensure userIds array is populated

### Variable replacement issues

- Variables are case-sensitive: `{{name}}` not `{{Name}}`
- Curly braces must be doubled: `{{name}}` not `{name}`
- Missing variables stay as-is (except `{{name}}` → "there")

## API Reference

### Macros

```typescript
// Get all macros for workspace
const macros = await getMacrosForWorkspace();

// Create a macro
await createMacro({
  name: "Order tracking",
  body: "Hi {{name}}, ...",
  tags: ["wismo", "shipping"],
  createdBy: userId,
});

// Replace variables
const text = replaceMacroVariables(macro.body, {
  customerName: "Alice",
  orderNumber: "#1234",
});
```

### Automation Rules

```typescript
// Apply automation rules to a ticket
await applyAutomationRules(ticketId, "ticket_created");

// Get enabled rules
const rules = await getEnabledAutomationRules("ticket_created");
```

### Assignment Rules

```typescript
// Auto-assign a ticket
const assigneeId = await autoAssignTicket(ticketId);

// Assign to specific user (bypasses rules)
await assignTicketToUser(ticketId, userId);
```

## Summary

Phase 3 brings puffin to feature parity with modern helpdesks by adding:

✅ **Unified inbox** with comprehensive filtering
✅ **Macros** for fast, consistent replies
✅ **Assignment rules** for balanced workload distribution
✅ **Automation rules** for intelligent ticket handling

These features work together to help support teams handle more tickets, faster, with less manual work.

**Next phases** will add multi-channel support, advanced analytics, SLA tracking, and customer self-service portals.
