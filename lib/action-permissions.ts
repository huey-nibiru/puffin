import type { ActionType } from "@/app/ticket-queue/_shared/action-types";
import { integrationEnvValue } from "@/lib/integration-env";

/**
 * Phase 2: Per-action permissions and approval configuration.
 * Each action can be enabled/disabled via environment or settings.
 */

export type ActionPermissions = {
	enabled: boolean;
	requiresApproval: boolean;
};

export type RefundLimits = {
	maxPercentage: number | null; // e.g. 100 for full refund
	maxAmount: number | null; // e.g. 500.00
	dailyMaxAmount: number | null; // e.g. 5000.00
	dailyMaxCount: number | null; // e.g. 50 refunds per day
};

export type ApprovalMode = "draft_only" | "approve_first" | "auto_with_restrictions";

export type ApprovalConfig = {
	mode: ApprovalMode;
	/** Only propose actions for these labels/topics (when mode is auto_with_restrictions) */
	allowedLabels: string[];
	/** Topics that always escalate to human */
	handoverTopics: string[];
	/** Allow customer to request human handoff */
	allowCustomerHandoff: boolean;
};

const DEFAULT_ACTION_PERMISSIONS: Record<ActionType, ActionPermissions> = {
	issue_refund: { enabled: true, requiresApproval: true },
	refund_to_store_credit: { enabled: true, requiresApproval: true },
	issue_replacement: { enabled: true, requiresApproval: true },
	reship_order: { enabled: true, requiresApproval: true },
	cancel_order: { enabled: true, requiresApproval: true },
	change_shipping_address: { enabled: true, requiresApproval: true },
	modify_order_items: { enabled: true, requiresApproval: true },
	hold_fulfillment: { enabled: true, requiresApproval: true },
	release_fulfillment_hold: { enabled: true, requiresApproval: true },
	create_draft_order: { enabled: true, requiresApproval: true },
	tag_order: { enabled: true, requiresApproval: true },
	manage_subscription: { enabled: true, requiresApproval: true },
	send_tracking_info: { enabled: true, requiresApproval: false },
	send_info_reply: { enabled: true, requiresApproval: false },
	escalate_to_human: { enabled: true, requiresApproval: false },
	other: { enabled: true, requiresApproval: false },
};

const DEFAULT_REFUND_LIMITS: RefundLimits = {
	maxPercentage: 100, // Allow full refunds by default
	maxAmount: null, // No amount limit by default
	dailyMaxAmount: null, // No daily amount limit
	dailyMaxCount: null, // No daily count limit
};

const DEFAULT_APPROVAL_CONFIG: ApprovalConfig = {
	mode: "approve_first",
	allowedLabels: [],
	handoverTopics: [],
	allowCustomerHandoff: true,
};

export async function getActionPermissions(
	actionType: ActionType,
): Promise<ActionPermissions> {
	const envKey = `ACTION_PERMISSION_${actionTypeToEnvKey(actionType)}`;
	const stored = await integrationEnvValue(envKey);
	
	if (stored) {
		try {
			const parsed = JSON.parse(stored);
			return {
				enabled: parsed.enabled ?? DEFAULT_ACTION_PERMISSIONS[actionType].enabled,
				requiresApproval: parsed.requiresApproval ?? DEFAULT_ACTION_PERMISSIONS[actionType].requiresApproval,
			};
		} catch {
			// Fall through to defaults
		}
	}

	// Check individual env vars for backward compatibility
	const enabledEnv = process.env[`${envKey}_ENABLED`];
	const approvalEnv = process.env[`${envKey}_REQUIRES_APPROVAL`];

	return {
		enabled: enabledEnv ? enabledEnv === "true" : DEFAULT_ACTION_PERMISSIONS[actionType].enabled,
		requiresApproval: approvalEnv ? approvalEnv === "true" : DEFAULT_ACTION_PERMISSIONS[actionType].requiresApproval,
	};
}

export async function getAllActionPermissions(): Promise<Record<ActionType, ActionPermissions>> {
	const result: Record<string, ActionPermissions> = {};
	for (const actionType of Object.keys(DEFAULT_ACTION_PERMISSIONS) as ActionType[]) {
		result[actionType] = await getActionPermissions(actionType);
	}
	return result as Record<ActionType, ActionPermissions>;
}

export async function getRefundLimits(): Promise<RefundLimits> {
	const stored = await integrationEnvValue("REFUND_LIMITS");
	
	if (stored) {
		try {
			const parsed = JSON.parse(stored);
			return {
				maxPercentage: parsePositiveNumber(parsed.maxPercentage) ?? DEFAULT_REFUND_LIMITS.maxPercentage,
				maxAmount: parsePositiveNumber(parsed.maxAmount) ?? DEFAULT_REFUND_LIMITS.maxAmount,
				dailyMaxAmount: parsePositiveNumber(parsed.dailyMaxAmount) ?? DEFAULT_REFUND_LIMITS.dailyMaxAmount,
				dailyMaxCount: parsePositiveInt(parsed.dailyMaxCount) ?? DEFAULT_REFUND_LIMITS.dailyMaxCount,
			};
		} catch {
			// Fall through to env vars
		}
	}

	// Check individual env vars
	return {
		maxPercentage: parsePositiveNumber(process.env.REFUND_MAX_PERCENTAGE) ?? DEFAULT_REFUND_LIMITS.maxPercentage,
		maxAmount: parsePositiveNumber(process.env.REFUND_MAX_AMOUNT) ?? DEFAULT_REFUND_LIMITS.maxAmount,
		dailyMaxAmount: parsePositiveNumber(process.env.REFUND_DAILY_MAX_AMOUNT) ?? DEFAULT_REFUND_LIMITS.dailyMaxAmount,
		dailyMaxCount: parsePositiveInt(process.env.REFUND_DAILY_MAX_COUNT) ?? DEFAULT_REFUND_LIMITS.dailyMaxCount,
	};
}

export async function getApprovalConfig(): Promise<ApprovalConfig> {
	const stored = await integrationEnvValue("APPROVAL_CONFIG");
	
	if (stored) {
		try {
			const parsed = JSON.parse(stored);
			return {
				mode: isApprovalMode(parsed.mode) ? parsed.mode : DEFAULT_APPROVAL_CONFIG.mode,
				allowedLabels: Array.isArray(parsed.allowedLabels) ? parsed.allowedLabels : DEFAULT_APPROVAL_CONFIG.allowedLabels,
				handoverTopics: Array.isArray(parsed.handoverTopics) ? parsed.handoverTopics : DEFAULT_APPROVAL_CONFIG.handoverTopics,
				allowCustomerHandoff: typeof parsed.allowCustomerHandoff === "boolean" ? parsed.allowCustomerHandoff : DEFAULT_APPROVAL_CONFIG.allowCustomerHandoff,
			};
		} catch {
			// Fall through to env vars
		}
	}

	// Check individual env vars
	const modeEnv = process.env.APPROVAL_MODE;
	const allowedLabelsEnv = process.env.APPROVAL_ALLOWED_LABELS;
	const handoverTopicsEnv = process.env.APPROVAL_HANDOVER_TOPICS;
	const allowCustomerHandoffEnv = process.env.APPROVAL_ALLOW_CUSTOMER_HANDOFF;

	return {
		mode: isApprovalMode(modeEnv) ? modeEnv : DEFAULT_APPROVAL_CONFIG.mode,
		allowedLabels: allowedLabelsEnv ? allowedLabelsEnv.split(",").map(s => s.trim()).filter(Boolean) : DEFAULT_APPROVAL_CONFIG.allowedLabels,
		handoverTopics: handoverTopicsEnv ? handoverTopicsEnv.split(",").map(s => s.trim()).filter(Boolean) : DEFAULT_APPROVAL_CONFIG.handoverTopics,
		allowCustomerHandoff: allowCustomerHandoffEnv ? allowCustomerHandoffEnv === "true" : DEFAULT_APPROVAL_CONFIG.allowCustomerHandoff,
	};
}

function actionTypeToEnvKey(actionType: ActionType): string {
	return actionType.toUpperCase().replace(/_/g, "_");
}

function parsePositiveNumber(value: unknown): number | null {
	if (typeof value === "number" && value > 0 && Number.isFinite(value)) {
		return value;
	}
	if (typeof value === "string") {
		const parsed = Number(value);
		if (Number.isFinite(parsed) && parsed > 0) {
			return parsed;
		}
	}
	return null;
}

function parsePositiveInt(value: unknown): number | null {
	const num = parsePositiveNumber(value);
	if (num !== null && Number.isInteger(num)) {
		return num;
	}
	return null;
}

function isApprovalMode(value: unknown): value is ApprovalMode {
	return value === "draft_only" || value === "approve_first" || value === "auto_with_restrictions";
}
