import { eq } from "drizzle-orm";

import { db } from "@/db";
import { tickets } from "@/db/schema";
import { parseItemQuantitySelections } from "@/lib/shopify/line-quantity";
import { getOrderById } from "@/lib/shopify/orders";
import { valueFromUnitSelections } from "@/lib/shopify/unit-selection";
import { currentBrand } from "@/lib/workspace";
import {
	decideConfirmGuardrails,
	DEFAULT_AGENT_TOOL,
} from "@/lib/triage/agent-tool";
import { loadGuardrailContext } from "@/lib/triage/guardrail-context";

export async function confirmGuardrailBlock(
	ticketId: string,
	actionType: string,
	payload: Record<string, unknown>,
): Promise<string | null> {
	const [ticket] = await db
		.select({
			orderId: tickets.orderId,
			customerEmail: tickets.customerEmail,
			category: tickets.category,
			message: tickets.message,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	if (!ticket) return "Ticket not found.";

	const quantities =
		actionType === "issue_refund"
			? parseItemQuantitySelections(payload, "refundItemQuantities", 100)
			: actionType === "issue_replacement"
				? parseItemQuantitySelections(
						payload,
						"replacementItemQuantities",
						100,
					)
				: null;
	const order = ticket.orderId ? await getOrderById(ticket.orderId) : null;
	const selectedValue = valueFromUnitSelections(
		order?.lineItems ?? [],
		quantities ?? [],
	);
	const refundAmount =
		typeof payload.refundAmount === "number"
			? payload.refundAmount
			: actionType === "issue_refund"
				? selectedValue
				: null;
	const replacementValue =
		typeof payload.replacementValue === "number"
			? payload.replacementValue
			: actionType === "issue_replacement"
				? selectedValue
				: null;
	const guardrails = await loadGuardrailContext({
		ticketId,
		customerEmail: ticket.customerEmail,
		orderId: ticket.orderId,
		category: ticket.category,
		emailText: ticket.message ?? "",
		refundAmount,
		replacementValue,
		writerOwnsOrder: Boolean(ticket.orderId),
		hasSelectedUnits:
			actionType === "issue_refund" || actionType === "issue_replacement"
				? Boolean(quantities?.length)
				: undefined,
		hasShippingAddress: Boolean(order?.shippingAddress?.address1),
		orderUnfulfilled:
			(order?.fulfillmentStatus ?? "").toLowerCase() !== "fulfilled",
		humanOverride: payload.guardrailOverride === true,
	});
	const decision = decideConfirmGuardrails({
		config: currentBrand()?.agentTool ?? DEFAULT_AGENT_TOOL,
		category: ticket.category,
		proposedAction: actionType,
		orders: order
			? [
					{
						shopifyOrderId: order.shopifyOrderId,
						total: order.total,
						refundedAmount: order.refundedAmount,
					},
				]
			: [],
		matchedOrderId: ticket.orderId,
		guardrails: { ...guardrails, confirmTime: true },
	});
	return decision.propose
		? null
		: (decision.summaryNote ?? "This action is blocked.");
}
