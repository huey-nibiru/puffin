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

export function isActionType(value: string): value is ActionType {
	return (ACTION_TYPES as readonly string[]).includes(value);
}
