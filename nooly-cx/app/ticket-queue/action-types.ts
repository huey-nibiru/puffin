export const ACTION_TYPES = [
	"issue_refund",
	"issue_replacement",
	"resend_item",
	"apply_discount_code",
	"fix_discount_code",
	"send_tracking_info",
	"send_info_reply",
	"escalate_to_human",
	"no_action_needed",
	"other",
] as const;

export type ActionType = (typeof ACTION_TYPES)[number];

export const ACTION_TYPE_LABELS: Record<ActionType, string> = {
	issue_refund: "Issue refund",
	issue_replacement: "Issue replacement",
	resend_item: "Resend item",
	apply_discount_code: "Apply discount code",
	fix_discount_code: "Fix discount code",
	send_tracking_info: "Send tracking info",
	send_info_reply: "Send info reply",
	escalate_to_human: "Escalate to human",
	no_action_needed: "No action needed",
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
	resend_item: [
		"The item will be resent from the matched order.",
		"Then we'll send the reply above.",
	],
	apply_discount_code: [
		"A discount code will be applied for this customer.",
		"Then we'll send the reply above.",
	],
	fix_discount_code: [
		"We'll correct the discount code on their order or account.",
		"Then we'll send the reply above.",
	],
	send_tracking_info: [
		"We'll look up tracking for the matched order.",
		"Then we'll send the reply above.",
	],
	send_info_reply: [
		"No store change.",
		"We'll send the reply above.",
	],
	escalate_to_human: [
		"Nothing will run automatically.",
		"You'll handle this ticket yourself.",
	],
	no_action_needed: [
		"No refund, replacement, or store change.",
		"We may still send the reply above.",
	],
	other: [
		"You'll confirm what should happen next.",
		"We'll send the reply above if there is one.",
	],
};

export function isActionType(value: string): value is ActionType {
	return (ACTION_TYPES as readonly string[]).includes(value);
}

export const TICKET_CATEGORY_LABELS: Record<string, string> = {
	damaged_item: "Damaged item",
	refund_request: "Refund request",
	wismo: "Where is my order",
	missing_item: "Missing item",
	general_inquiry: "General inquiry",
	other: "Other",
};
