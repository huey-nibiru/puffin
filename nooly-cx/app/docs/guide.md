This guide is for support agents working customer email in Nooly CX. Tickets are created automatically from inbound mail. Your job is to review the proposed action, write or send the reply, and keep the queue moving.

---

## Signing in

Access is by invitation. Sign in with the Google account that was invited. If you can log in with Google but see **ACCESS DENIED**, ask an admin to invite that email in Settings.

---

## The workspace

After you sign in you land on the queue. The screen has four parts:

1. **Sidebar** — switch queue views, open **My Metrics**, open **Store** (customers and products), create an order link, open this documentation, or go to Settings.
2. **Queue** — the list of tickets in the current view, newest first.
3. **Conversation** — the customer thread, internal remarks, and the reply composer.
4. **Ticket details** — assignment, detected reason, approval outcome, customer profile, and matched order.

Select a ticket in the queue to open the conversation and details.

Collapse the sidebar with the arrow next to the Nooly mark if you need more room.

---

## Queue views

### My Tickets

Tickets **you** have claimed. When you assign a ticket to yourself it leaves **Open** and only appears here.

### My Metrics

Your standing: tickets closed today vs your daily target, how many you currently have claimed, lifetime closes and refunds, average handle time, and how often you change the AI’s proposed action.

### Open

The shared inbox. These are **open tickets that nobody has claimed yet**. Claim a ticket before you work it so two people are not writing the same customer.

### Snoozed

Tickets set aside for later (waiting on the customer, a supplier, or more information). Press **S** on a ticket to snooze it.

### Closed

Resolved tickets. A ticket lands here when you **Send & Close**.

### Spam and Trash

Tickets already marked spam or trash. They stay out of the working queue and should not be treated as live support.

---

## Store

The **Store** dropdown in the sidebar is the live Shopify catalog for this shop. Use it when you need to look someone up or check stock without leaving Nooly CX.

Open or refresh the page to see current Shopify data. The spreadsheet does not change by itself while you leave it open — if a customer just placed an order, reload to see the new spend or inventory.

### Customers

A spreadsheet of store customers, one row each, left to right:

- **Customer name**
- **Customer email**
- **Email subscription** — Subscribed or Unsubscribed
- **Location**
- **Orders** — how many orders they have placed
- **Amount spent** — lifetime spend

Click **Orders** or **Amount spent** to sort. The first click is highest first; click again to reverse.

Use **Search name or email** in the page header to find someone across the whole store, not just the current page. Press Enter to search. **Clear** returns you to the full list. Sort and pagination keep the current search.

### Products

A spreadsheet of store products, one row each, left to right:

- **Image**
- **Name**
- **Price**
- **Availability** — on-hand inventory. **Out of stock** when the count is 0; **Not tracked** when Shopify is not tracking inventory for that product. Negative numbers mean the item was oversold.

Click **Price** or **Availability** to sort. The first click is highest first; click again to reverse.

---

## Reading the queue

Each row shows the customer name (or email), wait time, and short tags for the category and proposed action.

- A **lime green tag** shows who the ticket is assigned to, or **Unassigned**.
- A **lime rail** on the left means the ticket is waiting on you.
- A **red dashed rail** means we could not match a Shopify order. Confirm the customer and order by hand before refunding or replacing.
- A **red wait time** means there is a pending action to approve, or the ticket was escalated to a human.
- **Reply only** (grey rail) means the next step is an informational reply (tracking or a written answer), not a store change.

---

## Claiming a ticket

Next to the customer name in the conversation header, a bubble shows **Unassigned** or the teammate who claimed the ticket. Click it to assign or reassign.

1. Open an unassigned ticket from **Open**.
2. Click the **Unassigned** bubble and pick yourself or a teammate from the list.
3. Claimed tickets leave **Open** and appear under that person's **My Tickets**.

If the bubble already has your name, you have it. Use the same list to reassign it to a teammate or send it back to **Unassigned** (it returns to **Open**). Admins can take over or reassign tickets that belong to someone else.

Work from **My Tickets** once you have claimed something so the shared inbox stays clean.

---

## Ticket details

### Detected reason

The violet **Detected reason · Action** card is the AI’s read of the email. It is only visible to the team — never sent to the customer.

It pairs a **category** (damaged item, refund request, where is my order, missing item, general inquiry, or other) with a **proposed action**:

- **Issue refund** — refund the matched Shopify order. You can edit the dollar amount before confirming. The order total is shown for reference.
- **Issue replacement** — create a replacement for the matched order.
- **Send tracking info** — look up tracking on the matched order. Shipment status, carrier, tracking number, and a tracking link appear here when available.
- **Send info reply** — no store change; send a written reply.
- **Escalate to Management** — pick an admin from the dropdown (name and email). Confirming assigns the ticket to that admin and emails them the ticket details for management attention. A remark records that the escalation email was sent.
- **Other** — confirm what should happen next, then send a reply if there is one.

**Change** lets you pick a different action. **Confirm** approves the pending action. Either one writes an internal remark automatically so the rest of the team can see what was decided.

**What happens when you approve** spells out the next steps in plain language. If there is no order match, a warning asks you to confirm the customer manually before you proceed.

### Customer profile

Name, email, phone, how long they have been a customer, and a standing briefing from Shopify (loyalty, spend, last order). **Show more** expands lifetime spend, average order, subscription and RFM standing, refund rate, cancelled and high-risk orders, prior tickets, replacements, refunds, and tags.

### Their order

The Shopify order matched to this email: number, status, and line items. If nothing matched, do not assume an order — look the customer up before refunding or replacing.

---

## The conversation

The middle pane has two tabs.

### Customer messages

The email thread with the customer, including attachments. Support replies you have already sent appear here too.

### Remarks

Internal notes. The customer never sees these. Use them for context the next agent will need (partial refund, waiting on a photo, which variant to replace, and so on). Confirming or changing the issue summary also adds a remark automatically.

Switch to **Remarks**, type in the composer, and click **Add remark**.

---

## Writing a reply

The composer at the bottom of the conversation is how you email the customer. Drag the handle above it to give yourself more room.

- Replies go out as **Email**.
- A draft may already be filled in from triage. Edit it before you send.
- Type **/** at the start of a line for slash commands: tracking, refund, replace, greeting, sign off. Arrow keys to choose, Enter to insert, Escape to dismiss.
- The **zap** control opens **macros** (order tracking, refund issued, damaged item, greeting, sign off). `{{name}}` is replaced with the customer’s name.
- You can attach files (images, video, or documents). Keep attachments under 15 MB.
- Toolbar: bold, italic, underline, links, and emoji.

**Send** emails the customer and leaves the ticket in its current view.

**Send & Close** emails the customer and moves the ticket to **Closed**.

You cannot send from **Spam** or **Trash**.

---

## Keyboard shortcuts

These work when you are not typing in the composer or another field.

| Key | Action |
| --- | --- |
| **A** | Confirm the pending action |
| **E** | Edit the drafted reply in the details pane |
| **O** | Choose a different action |
| **S** | Snooze the ticket (move it to Snoozed) |
| **Escape** | Close the edit or action picker |

---

## Suggested flow

1. Open **Open** and pick the oldest ticket that needs you.
2. Read the thread and check whether the order matched.
3. **Assign to me** so it moves to **My Tickets**.
4. Confirm or change the detected action. For refunds, check the amount.
5. Edit the reply (or use a slash command / macro).
6. Add a remark if the next person will need context.
7. **Send** if you are still waiting on something; **Send & Close** if the issue is done.
8. Press **S** to snooze if you cannot finish yet.

---

## Create order

Use **Create order** when you need a checkout link for replacement bottles, extra flavors, or pumps — for example a goodwill order that is not a like-for-like replacement on the original order.

1. Set quantities for each product.
2. Optionally turn on **stock up** and pick the first ship date for a subscription-style order.
3. Create the link. The Shopify checkout URL appears below the button — copy it into your reply. Turn on **Auto-ship** to send a Recharge subscription checkout (every 3 months) instead of a one-time draft.

---

## Settings

**Settings** shows your name, email, and role (**Agent** or **Admin**). Sign out from this page.

Admins can:

- **Invite an agent** by email. The invitee must sign in with that Google account.
- See the **Agents** list and change someone’s status (invited, active, or revoked). Revoked users cannot use the app.

---

## What the system does for you

Inbound Gmail is triaged automatically. Real support issues become tickets with a category, a proposed action, a reply draft, and (when possible) a matched Shopify order. Marketing, receipts, vendor mail, and similar messages are ignored and do not enter the queue.

You are the last check: confirm the customer, the order, and the action, then send a reply that sounds like Nooly.
