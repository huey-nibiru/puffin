import {
	hasStoredUnitSelection,
	type NamedLine,
} from "@/lib/shopify/unit-selection";
import type { ItemQuantitySelection } from "@/lib/shopify/line-quantity";

export const MAX_RESOLUTION_BATCH = 25;

export type BatchSkipReason =
	| "unclaimed"
	| "cannot_edit"
	| "unmatched"
	| "cancelled"
	| "fully_refunded"
	| "already_executed"
	| "choose_units"
	| "wrong_action"
	| "guardrail";

export type BatchTicketSnapshot = {
	ticketId: string;
	assignedTo: string | null;
	canEdit: boolean;
	orderId: string | null;
	cancelled: boolean;
	fullyRefunded: boolean;
	alreadyExecuted: boolean;
	actionType: string | null;
	quantities: ItemQuantitySelection[] | null;
};

export function skipReasonForBatchTicket(
	ticket: BatchTicketSnapshot,
	wanted: "issue_refund" | "issue_replacement",
): string | null {
	if (!ticket.assignedTo) return "Unclaimed. Claim the ticket first.";
	if (!ticket.canEdit) return "You cannot edit this ticket.";
	if (!ticket.orderId) return "No matching Shopify order.";
	if (ticket.cancelled) return "The matched order is cancelled.";
	if (wanted === "issue_refund" && ticket.fullyRefunded) {
		return "The matched order is already fully refunded.";
	}
	if (ticket.alreadyExecuted) return "This resolution was already executed.";
	if (ticket.actionType && ticket.actionType !== wanted) {
		return wanted === "issue_refund"
			? "This ticket is not proposing a refund."
			: "This ticket is not proposing a replacement.";
	}
	if (!hasStoredUnitSelection(ticket.quantities)) {
		return "Choose units on the ticket first.";
	}
	return null;
}

export function namedUnitsForRemark(
	lines: NamedLine[],
	quantities: ItemQuantitySelection[],
): Array<{ name: string; quantity: number }> {
	return quantities
		.map((entry) => {
			const item = lines[entry.index];
			const name = (item?.name || item?.title || "item").trim();
			return { name, quantity: entry.quantity };
		})
		.filter((line) => line.quantity > 0);
}
