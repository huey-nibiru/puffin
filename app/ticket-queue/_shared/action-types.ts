export const ACTION_TYPES = [
	"issue_refund",
	"refund_to_store_credit",
	"issue_replacement",
	"reship_order",
	"cancel_order",
	"change_shipping_address",
	"modify_order_items",
	"hold_fulfillment",
	"release_fulfillment_hold",
	"create_draft_order",
	"tag_order",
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
	refund_to_store_credit: "Refund to store credit",
	issue_replacement: "Issue replacement",
	reship_order: "Reship order",
	cancel_order: "Cancel order",
	change_shipping_address: "Change shipping address",
	modify_order_items: "Modify order items",
	hold_fulfillment: "Hold fulfillment",
	release_fulfillment_hold: "Release fulfillment hold",
	create_draft_order: "Create draft order",
	tag_order: "Tag order",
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
	refund_to_store_credit: [
		"A refund will be issued as store credit on the matched Shopify order.",
		"Then we'll send the reply above.",
	],
	issue_replacement: [
		"A replacement will be created for the matched order.",
		"Then we'll send the reply above.",
	],
	reship_order: [
		"Selected items will be reshipped for the matched order.",
		"Then we'll send the reply above.",
	],
	cancel_order: [
		"The matched Shopify order will be cancelled, restocked, and refunded.",
		"Then we'll send the reply above.",
	],
	change_shipping_address: [
		"The shipping address will be updated on the matched order.",
		"Then we'll send the reply above.",
	],
	modify_order_items: [
		"Order items will be added, removed, or quantities changed.",
		"Then we'll send the reply above.",
	],
	hold_fulfillment: [
		"Fulfillment will be held on the matched order.",
		"Then we'll send the reply above.",
	],
	release_fulfillment_hold: [
		"Fulfillment hold will be released on the matched order.",
		"Then we'll send the reply above.",
	],
	create_draft_order: [
		"A draft order with a payment link will be created.",
		"Then we'll send the reply above.",
	],
	tag_order: [
		"Tags will be added to the matched order.",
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
): value is "issue_refund" | "refund_to_store_credit" | "issue_replacement" | "reship_order" | "cancel_order" | "change_shipping_address" | "modify_order_items" | "hold_fulfillment" | "release_fulfillment_hold" | "create_draft_order" | "tag_order" {
	return (
		value === "issue_refund" ||
		value === "refund_to_store_credit" ||
		value === "issue_replacement" ||
		value === "reship_order" ||
		value === "cancel_order" ||
		value === "change_shipping_address" ||
		value === "modify_order_items" ||
		value === "hold_fulfillment" ||
		value === "release_fulfillment_hold" ||
		value === "create_draft_order" ||
		value === "tag_order"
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
