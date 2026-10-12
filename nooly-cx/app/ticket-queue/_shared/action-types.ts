export const ACTION_TYPES = [
	"issue_refund",
	"issue_replacement",
	"cancel_order",
	"manage_subscription",
	"send_tracking_info",
	"send_info_reply",
	"escalate_to_human",
	"other",
] as const;

export type ActionType = (typeof ACTION_TYPES)[number];

/** Expected confirm failures are returned, because production strips thrown server-action messages. */
export function confirmedActionError(
	result: Record<string, unknown> | null | undefined,
): string | null {
	if (!result || typeof result.error !== "string") return null;
	const message = result.error.trim();
	return message || null;
}

export const ACTION_TYPE_LABELS: Record<ActionType, string> = {
	issue_refund: "Issue refund",
	issue_replacement: "Issue replacement",
	cancel_order: "Cancel order",
	manage_subscription: "Manage subscription",
	send_tracking_info: "Send tracking info",
	send_info_reply: "Send info reply",
	escalate_to_human: "Escalate to Management",
	other: "Other",
};

/** What approving the pending action will do. Last line is the emphasized step. */
export const ACTION_APPROVAL_DESCRIPTIONS: Record<ActionType, string[]> = {
	issue_refund: [
		"A refund will be issued on the matched Shopify order.",
		"Then we'll send the reply above.",
	],
	issue_replacement: [
		"A replacement will be created for the matched order.",
		"Then we'll send the reply above.",
	],
	cancel_order: [
		"The matched Shopify order will be cancelled, restocked, and refunded.",
		"Then we'll send the reply above.",
	],
	manage_subscription: [
		"Pause, renew, or cancel the subscription from the Recharge icon.",
		"Then we'll send the reply above.",
	],
	send_tracking_info: [
		"We'll look up tracking for the matched order.",
		"Then we'll send the reply above.",
	],
	send_info_reply: [
		"No store change.",
		"You may still send the drafted reply provided.",
	],
	escalate_to_human: [
		"This ticket will be assigned to the selected admin.",
		"We'll email them the ticket details for management attention.",
	],
	other: [
		"You'll confirm what should happen next.",
		"Send the drafted reply provided if there is one.",
	],
};

export function isActionType(value: string): value is ActionType {
	return (ACTION_TYPES as readonly string[]).includes(value);
}

export function isShopifyResolutionAction(
	value: string | null | undefined,
): value is "issue_refund" | "issue_replacement" | "cancel_order" {
	return (
		value === "issue_refund" ||
		value === "issue_replacement" ||
		value === "cancel_order"
	);
}

export function isSubscriptionAction(
	value: string | null | undefined,
): value is "manage_subscription" {
	return value === "manage_subscription";
}

/** Confirm lives on the dedicated refund, replacement, or cancel card, not the Issue Summary. */
export function isCardConfirmAction(
	value: string | null | undefined,
): boolean {
	return isShopifyResolutionAction(value);
}

export const TICKET_CATEGORY_LABELS: Record<string, string> = {
	damaged_item: "Damaged item",
	refund_request: "Refund request",
	wismo: "Where is my order",
	missing_item: "Missing item",
	general_inquiry: "General inquiry",
	other: "Other",
};

/** Copy shown on the Issue Summary card, e.g. "Damaged item · Issue refund". */
export function issueSummaryLabel(
	actionType: ActionType | null,
	category: string | null,
): string {
	const action = actionType ? ACTION_TYPE_LABELS[actionType] : null;
	const categoryLabel = category
		? (TICKET_CATEGORY_LABELS[category] ?? category)
		: null;
	if (action && categoryLabel) return `${categoryLabel} · ${action}`;
	return action ?? categoryLabel ?? "Needs triage";
}
