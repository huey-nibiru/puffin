# Puffin support desk for Shopify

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

1. Create a workspace and invite the people who answer customers.
2. Connect the Shopify store. Orders, customers, products, refunds, replacements, and cancellations are then available on the ticket.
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

## Develop

The Next.js app is the repository root.

```bash
npm install
npm run dev
