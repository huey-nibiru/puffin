"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { attachments, auditLog, emails, orderUpdates, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { currentBrand, formatTicketNumber } from "@/lib/workspace";
import { createProposedAction } from "@/lib/triage/create-proposed-action";
import { getOrderById } from "@/lib/shopify/orders";
import { runDamageIntake } from "@/lib/triage/run-damage-intake";
import { decideAgentProposal, DEFAULT_AGENT_TOOL } from "@/lib/triage/agent-tool";
import { loadGuardrailContext } from "@/lib/triage/guardrail-context";
import { valueFromUnitSelections } from "@/lib/shopify/unit-selection";
import { getOrderUpdateById, markOrderUpdateTicketed } from "./queries";

export type CreateTicketFromOrderUpdateResult =
	| { ok: true; ticketId: string; ticketNumber: string }
	| { ok: false; error: string };

/**
 * Opens a damaged_item ticket from an order-update notification and proposes
 * a replacement for agent review.
 */
export async function createTicketFromOrderUpdate(
	updateId: string,
): Promise<CreateTicketFromOrderUpdateResult> {
	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) {
		return { ok: false, error: "Sign in to create a ticket." };
	}

	const update = await getOrderUpdateById(updateId);
	if (!update) return { ok: false, error: "Order update not found." };
	if (update.status === "ticketed" && update.ticketId) {
		return {
			ok: true,
			ticketId: update.ticketId,
			ticketNumber: formatTicketNumber(update.ticketId),
		};
	}
	if (update.status !== "new") {
		return { ok: false, error: "This update is no longer open." };
	}

	const sourceEmail = update.emailId
		? (
				await db
					.select({
						id: emails.id,
						gmailThreadId: emails.gmailThreadId,
						receivedAt: emails.receivedAt,
					})
					.from(emails)
					.where(eq(emails.id, update.emailId))
					.limit(1)
			)[0]
		: null;

	const customerEmail =
		update.customerEmail?.trim().toLowerCase() ||
		currentBrand()?.supportFromEmail ||
		"unknown@support.local";
	const message = `${update.summary}. Opened from Tools → Workflows.`;
	const aiSummary = `Agent opened a ticket from Shopify Flow workflow ${update.orderName}.`;
	const gmailThreadId =
		sourceEmail?.gmailThreadId ?? `order-update-${update.id}`;

	try {
		const [ticket] = await db
			.insert(tickets)
			.values({
				gmailThreadId,
				customerEmail,
				customerName: update.customerName,
				message,
				category: "damaged_item",
				priority: "high",
				orderId: update.orderId,
				orderMatchConfidence: update.orderId ? "1.000" : null,
				aiSummary,
				aiCategoryConfidence: "1.000",
				openedAt: sourceEmail?.receivedAt ?? new Date(),
			})
			.returning();

		if (sourceEmail) {
			await db
				.update(emails)
				.set({
					ticketId: ticket.id,
					classificationStatus: "linked_to_ticket",
					ignoreReason: null,
					updatedAt: new Date(),
				})
				.where(eq(emails.id, sourceEmail.id));
			await db
				.update(attachments)
				.set({ ticketId: ticket.id })
				.where(eq(attachments.emailId, sourceEmail.id));
		}

		await db.insert(auditLog).values({
			entityType: "ticket",
			entityId: ticket.id,
			event: "ticket.created",
			actorType: "user",
			actorId: session.user.id,
			metadata: {
				source: "order_update",
				orderUpdateId: update.id,
				orderUpdateType: update.type,
			},
		});

		await markOrderUpdateTicketed(update.id, ticket.id);

		const order = update.orderId ? await getOrderById(update.orderId) : null;
		const intake = await runDamageIntake({
			ticketId: ticket.id,
			emailId: sourceEmail?.id ?? ticket.id,
			emailText: message,
			customerName: update.customerName,
			order,
			category: "damaged_item",
		});
		const proposed = intake.proposedAction ?? "send_info_reply";
		const selectedQuantities =
			((intake.payload.replacementItemQuantities as
				| Array<{ index: number; quantity: number }>
				| undefined) ??
				(intake.payload.refundItemQuantities as
					| Array<{ index: number; quantity: number }>
					| undefined) ??
				[]);
		const selectedValue = valueFromUnitSelections(
			order?.lineItems ?? [],
			selectedQuantities,
		);
		const guardrails = await loadGuardrailContext({
			ticketId: ticket.id,
			customerEmail,
			orderId: update.orderId,
			category: "damaged_item",
			emailText: message,
			refundAmount: proposed === "issue_refund" ? selectedValue : undefined,
			replacementValue:
				proposed === "issue_replacement" ? selectedValue : undefined,
			writerOwnsOrder: Boolean(update.orderId),
			hasSelectedUnits: selectedQuantities.length > 0,
			hasShippingAddress: Boolean(order?.shippingAddress?.address1),
		});
		const decision = decideAgentProposal({
			config: currentBrand()?.agentTool ?? DEFAULT_AGENT_TOOL,
			category: "damaged_item",
			proposedAction: proposed,
			orders: order
				? [
						{
							shopifyOrderId: order.shopifyOrderId,
							total: order.total,
							refundedAmount: order.refundedAmount,
						},
					]
				: [],
			matchedOrderId: update.orderId,
			guardrails,
		});
		const blockedShop =
			!decision.propose &&
			(proposed === "issue_refund" || proposed === "issue_replacement");
		await createProposedAction({
			ticketId: ticket.id,
			type: blockedShop ? "send_info_reply" : proposed,
			replyDraft: intake.replyDraft,
			aiReasoning: [aiSummary, decision.summaryNote].filter(Boolean).join(" "),
			aiConfidence: 1,
			customerEmail,
			subject: `Re: ${update.summary}`,
			payload: blockedShop ? {} : intake.payload,
		});
		if (decision.summaryNote) {
			await db
				.update(tickets)
				.set({
					aiSummary: [aiSummary, decision.summaryNote].filter(Boolean).join(" "),
					updatedAt: new Date(),
				})
				.where(eq(tickets.id, ticket.id));
		}

		revalidatePath("/main");
		return {
			ok: true,
			ticketId: ticket.id,
			ticketNumber: formatTicketNumber(ticket.id),
		};
	} catch (error) {
		console.error("[createTicketFromOrderUpdate]", error);
		return { ok: false, error: "Could not create ticket. Try again." };
	}
}

export async function dismissOrderUpdate(
	updateId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
	const session = await auth();
	if (!session?.shopConnected) {
		return { ok: false, error: "Sign in to dismiss." };
	}

	const update = await getOrderUpdateById(updateId);
	if (!update) return { ok: false, error: "Order update not found." };
	if (update.status !== "new") return { ok: true };

	await db
		.update(orderUpdates)
		.set({ status: "dismissed", updatedAt: new Date() })
		.where(eq(orderUpdates.id, updateId));

	revalidatePath("/main");
	return { ok: true };
}
