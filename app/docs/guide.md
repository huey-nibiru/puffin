This guide is for support agents working the Shopify store they are signed into. Tickets are created automatically from that store's inbox. Your job is to review the proposed action, write or send the reply, and keep the queue moving.

---

## Signing in

Store owners create an account with email and a password. Puffin emails a code, and that address becomes the admin after the code is confirmed, then the shop is connected. Agents sign in by invitation, with the email and password an admin set or with the Google account that was invited. If you can sign in but see **ACCESS DENIED**, ask an admin to invite that email in Settings.

---

## The workspace

After you sign in you land on the queue. The screen has four parts:

1. **Sidebar** — switch queue views, open **My Metrics**, open **Store** (customers and products), create an order link, open this documentation, or go to Settings. Collapse **Ticket Queue** or **Store** to hide their nested links. At the bottom of the expanded sidebar, **Feedback** sends a note to the product team.
2. **Queue** — the list of tickets in the current view, newest first.
3. **Conversation** — the customer thread, internal remarks, and the reply composer.
4. **Ticket details** — assignment, detected reason, refund / replacement / cancel, order status, customer profile, and matched order.

Select a ticket in the queue to open the conversation and details.

Collapse the sidebar with the arrow next to the store name if you need more room. A yellow count on **Open** (or on **Ticket Queue** when that section or the sidebar is collapsed) is how many unassigned open tickets are waiting. A violet count on **My Tickets** is how many of your tickets have a new customer message you have not opened yet.

---

## Queue views

### My Tickets

Tickets **you** have claimed. When you assign a ticket to yourself it leaves **Open** and only appears here.

A new customer reply on one of these tickets highlights the row in **violet** (the same color as remarks) and adds to the number next to **My Tickets**. Opening the ticket clears the highlight and subtracts from that count. The count is remembered in this browser, so a refresh will not bring back tickets you already clicked.

### My Metrics

Your standing: tickets closed today vs your daily target, how many you currently have claimed, lifetime closes and refunds, average handle time, and how often you change the AI’s proposed action.

### Open

The shared inbox. These are **open tickets that nobody has claimed yet**. Claim a ticket before you work it so two people are not writing the same customer. The yellow number next to **Open** is that unassigned count.

### Snoozed

Tickets set aside for later (waiting on the customer, a supplier, or more information). Press **S** on a ticket, or choose **Snooze** from the status menu next to the assignment bubble.

### Closed

Resolved tickets. A ticket lands here when you **Send & Close**, or when you choose **Close** from the status menu.

### Spam and Trash

Tickets already marked spam or trash. They stay out of the working queue and should not be treated as live support.

---

## Store

The **Store** dropdown in the sidebar is the live Shopify catalog for this shop. Use it when you need to look someone up or check stock without leaving the desk.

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
- A **red dashed rail** means we could not match a Shopify order. Confirm the customer and order by hand before refunding, replacing, or cancelling.
- A **red wait time** means there is a pending action to approve, or the ticket was escalated to a human.
- **Reply only** (grey rail) means the next step is an informational reply (tracking or a written answer), not a store change.
- A **violet row** on **My Tickets** means a new customer message arrived and you have not opened that ticket yet.

---

## Alerts

Keep the app open while you work. After you click once in the page (browsers block sound until then), the desk plays a short alert when:

- A new ticket lands in **Open**
- A customer message arrives on a ticket in **My Tickets**

If you are already looking at that ticket, the sound still plays, but the row is not left unread.

While a ticket is open, the conversation updates on its own when new mail arrives on that thread. You do not need to reload.

---

## Claiming a ticket

Next to the customer name in the conversation header, a bubble shows **Unassigned** or the teammate who claimed the ticket. Click it to assign or reassign.

1. Open an unassigned ticket from **Open**.
2. Click the **Unassigned** bubble and pick yourself or a teammate from the list.
3. Claimed tickets leave **Open** and appear under that person's **My Tickets**.

If the bubble already has your name, you have it. Use the same list to reassign it to a teammate or send it back to **Unassigned** (it returns to **Open**). Admins can take over or reassign tickets that belong to someone else.

Work from **My Tickets** once you have claimed something so the shared inbox stays clean.

---

## Moving a ticket

Next to the assignment bubble is the ticket’s **status** (Open, Snoozed, Closed, Spam, or Trash). Click it to move the ticket. You must have the ticket claimed (or be an admin) to change status.

- **Open** — put it back in the working queue. After you choose Open, you land on **My Tickets** if it is still assigned to you.
- **Snooze** — park it until you can come back. Same as pressing **S**.
- **Close** — mark it resolved without sending a reply. Prefer **Send & Close** when you are emailing the customer.
- **Spam** — remove junk from the working queue.
- **Trash** — delete it from normal views.

Spam and Trash stay out of Open / My Tickets. You cannot send a customer reply from those views.

---

## Share in Slack

Sign in from **Integrations → Slack**, or from **Sign in with Slack** in the share panel. The first person to sign in connects the workspace. Everyone after that is sent into that same workspace automatically.

In ticket details, click the **Slack** icon. Pick a channel you already belong to, optionally add a note, and send. Type **@** in the note to tag a Slack teammate so they are notified. The note clears after the message is sent. Tagging people needs the Slack bot’s `users:read` permission. Add that scope, reinstall the app, and update the bot token in **Settings**. The card is posted as you. It includes the ticket number, customer name, category and proposed action, assignee, order (or none matched), and AI summary, plus a link back to the desk. The customer’s email and the full message stay in the desk. An internal remark records that you shared it.

---

## Ticket details

### Detected reason

The violet **Detected reason · Action** card is the AI’s read of the email. It is only visible to the team — never sent to the customer.

It pairs a **category** (damaged item, refund request, where is my order, missing item, general inquiry, or other) with a **proposed action**:

- **Issue refund** — refund the matched Shopify order. Set how many units of each line to refund, include or exclude shipping, or set a custom dollar amount. Confirm stays off until at least one unit is selected. The order total is shown for reference.
- **Issue replacement** — create a replacement for selected units on the matched order. Switch between refund and replacement on the same card. If units are unknown, quantities stay at 0 until you choose them.
- **Cancel order** — cancel the matched Shopify order, restock it, and refund it. Confirm only after you have checked the order in Shopify.
- **Manage subscription** — pause or cancel the customer's Recharge subscription. Choose the subscription if they have more than one. Pause pushes the next charge date by 1, 2, or 3 months. Cancel stops future charges. Confirm only after you have checked the plan and next charge date.
- **Send tracking info** — look up tracking on the matched order. Shipment status, carrier, tracking number, and a tracking link appear here when available.
- **Send info reply** — no store change; send a written reply.
- **Escalate to Management** — pick an admin from the dropdown (name and email). Confirming assigns the ticket to that admin and emails them the ticket details for management attention. A remark records that the escalation email was sent.
- **Other** — confirm what should happen next, then send a reply if there is one.

**Change** lets you pick a different action. **Confirm** approves the pending action. Either one writes an internal remark automatically so the rest of the team can see what was decided.

**What happens when you approve** spells out the next steps in plain language, including the units, for example `Replace 1× Peach Cobbler`. If there is no order match, a warning asks you to confirm the customer manually before you proceed.

Damaged-item tickets show **Damage intake**: photo status, whether bottles are confirmed, and the next customer email. A vague damage email asks which bottles broke and, if needed, for a photo. Confirm replacement or refund stays blocked until units are selected. You can override the photo status on that card.

Select tickets in the queue, then **Refund** or **Replace**. Review units and dollars, then confirm. Batch refund and replace is capped at 25 tickets. Tickets with no unit selection are skipped with “Choose units on the ticket first.” Failed tickets stay selected. A person can check **Override cooldown, prior refund, or repeat-replacement limits** when those guardrails would otherwise block confirm.

### Order status

Below the refund / replacement / cancel card, **Order status** shows what Shopify currently knows: payment, fulfillment, refunds already issued, replacements sent, and whether the order was cancelled. Use **View** (or the order number) to open the order in Shopify.

### Customer profile

Name, email, phone, how long they have been a customer, and a standing briefing from Shopify (loyalty, spend, last order). The standing pill is color-coded: lime is healthy, amber needs caution, red is alert. **Show more** expands lifetime spend, average order, subscription and RFM standing, refund rate, cancelled and high-risk orders, prior tickets, replacements, refunds, and tags.

Recent orders are listed on the profile. Click an order name to open it in Shopify. The order tied to this ticket is marked **Current**.

Open the **Shopify orders** icon in the right rail and use **Create new order** to make a paid checkout link for this customer. Copy the link or **Insert into reply**. That link is a new paid order, not a free replacement.

### Their order

The Shopify order matched to this email: number, status, line items, shipping destination, and tracking when it exists. **View** opens the order in Shopify. If nothing matched, do not assume an order — look the customer up before refunding, replacing, or cancelling.

---

## The conversation

The middle pane has two tabs.

### Customer messages

The email thread with the customer, including photos and other attachments they sent (including images pasted into the email). Support replies you have already sent appear here too.

Leave the ticket open and the thread stays current — new customer mail on this conversation shows up without a refresh.

### Remarks

Internal notes. The customer never sees these. Use them for context the next agent will need (partial refund, waiting on a photo, which variant to replace, and so on). Confirming or changing the issue summary also adds a remark automatically.

Switch to **Remarks**, type in the composer, and click **Add remark**.

---

## Writing a reply

The composer at the bottom of the conversation is how you email the customer. Drag the handle above it to give yourself more room.

Drafts are written in store signature: short, warm, specific to the order, and signed **store owner**. Edit them so they still sound like that — not like a support desk.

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

| Key        | Action                                     |
| ---------- | ------------------------------------------ |
| **A**      | Confirm the pending action                 |
| **E**      | Edit the drafted reply in the details pane |
| **O**      | Choose a different action                  |
| **S**      | Snooze the ticket (move it to Snoozed)     |
| **Escape** | Close the edit or action picker            |

---

## Suggested flow

1. Open **Open** and pick the oldest ticket that needs you.
2. Read the thread and check whether the order matched. Use **Order status** and **View** in Shopify if you need the live order.
3. **Assign to me** so it moves to **My Tickets**.
4. Confirm or change the detected action. For refunds, check the line items and amount. For order cancellations, confirm the order is the right one. For subscriptions, pick pause or cancel on the Recharge card.
5. Edit the reply (or use a slash command / macro) so it still sounds like the store.
6. Add a remark if the next person will need context.
7. **Send** if you are still waiting on something; **Send & Close** if the issue is done. Use the status menu to snooze, spam, trash, or close without a reply.
8. Press **S** to snooze if you cannot finish yet.

---

## Create order

Use **Create order** when you need a checkout link for replacement bottles, extra flavors, or pumps — for example a goodwill order that is not a like-for-like replacement on the original order.

Flavors currently in the catalog: Almond Croissant, Blueberry Pancake, Cinnamon Roll, Classic Vanilla, Cookie Butter, Dulce de Leche, Peach Cobble, and Salted Pistachio. A **Syrup Pump** can be added; it is not eligible for Stock Up discounts.

1. Set quantities for each product.
2. Optionally turn on **Stock Up** and pick the first ship date. Stock Up is a Recharge checkout that ships every three months. Bottle discounts: 5% at 2 bottles, 10% at 3, 15% at 4 or more. The pump is excluded from that discount.
3. Create the link. The Shopify checkout URL appears below the button — copy it into your reply.

From an open ticket, the Shopify orders panel can create the same kind of link already filled with that customer.

---

## Feedback

At the bottom of the expanded sidebar, **Feedback** is for suggesting an improvement or reporting an error. It is emailed to the product team. It is not a customer reply and it is not attached to a ticket.

---

## Settings

**Settings** shows your name, email, and role (**Agent** or **Admin**). Sign out from this page.

Admins can:

- **Invite an agent** by email. Set a password, or leave it blank so they sign in with Google.
- See the **Agents** list and change someone’s status (invited, active, or revoked). Revoked users cannot use the app.

---

## What the system does for you

Inbound Gmail is triaged automatically. Real support issues become tickets with a category, a proposed action, a reply draft, and (when possible) a matched Shopify order. Marketing, receipts, vendor mail, and similar messages are ignored and do not enter the queue. While you have the app open, new Open tickets and new messages on your tickets are called out with a sound and, for your tickets, a violet unread mark.

You are the last check: confirm the customer, the order, and the action, then send a reply that sounds like the store.

The AI will refuse to propose a shop change when there is no matched order the writer owns, damage intake is incomplete, a refund cap is empty, a refund or replacement is over the workspace limits, the customer was refunded in the last 30 days, or the ticket is a safety, allergen, legal, wholesale, or press case. Those tickets still open, with a note naming the guardrail. Settings → AI agent holds the guidance, action switches, and limits.
