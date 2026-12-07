/**
 * Phase 5: Subscription action permissions and limits
 * 
 * Similar to refund limits, but for subscription operations.
 */

import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { actions } from "@/db/schema";
import { integrationEnvValue } from "@/lib/integration-env";
import type { SubscriptionAction, SubscriptionActionLimits } from "./types";

const DEFAULT_LIMITS: SubscriptionActionLimits = {
	requireApproval: true,
	enabledActions: [
		"cancel",
		"pause",
		"resume",
		"skip_next",
		"delay_next",
		"swap_items",
		"apply_discount",
	],
	dailyMaxCancellations: null, // No limit by default
	dailyMaxPauses: null, // No limit by default
};

/**
 * Get subscription action limits from configuration
 */
export async function getSubscriptionLimits(): Promise<SubscriptionActionLimits> {
	const stored = await integrationEnvValue("SUBSCRIPTION_ACTION_LIMITS");
	
	if (stored) {
		try {
			const parsed = JSON.parse(stored);
			return {
				requireApproval: typeof parsed.requireApproval === "boolean" 
					? parsed.requireApproval 
					: DEFAULT_LIMITS.requireApproval,
				enabledActions: Array.isArray(parsed.enabledActions) 
					? parsed.enabledActions 
					: DEFAULT_LIMITS.enabledActions,
				dailyMaxCancellations: parsePositiveInt(parsed.dailyMaxCancellations) 
					?? DEFAULT_LIMITS.dailyMaxCancellations,
				dailyMaxPauses: parsePositiveInt(parsed.dailyMaxPauses) 
					?? DEFAULT_LIMITS.dailyMaxPauses,
			};
		} catch {
			// Fall through to env vars
		}
	}

	// Check individual env vars
	return {
		requireApproval: process.env.SUBSCRIPTION_REQUIRE_APPROVAL !== "false",
		enabledActions: parseEnabledActions(process.env.SUBSCRIPTION_ENABLED_ACTIONS),
		dailyMaxCancellations: parsePositiveInt(process.env.SUBSCRIPTION_DAILY_MAX_CANCELLATIONS) 
			?? DEFAULT_LIMITS.dailyMaxCancellations,
		dailyMaxPauses: parsePositiveInt(process.env.SUBSCRIPTION_DAILY_MAX_PAUSES) 
			?? DEFAULT_LIMITS.dailyMaxPauses,
	};
}

/**
 * Check if a subscription action is enabled
 */
export async function isSubscriptionActionEnabled(
	action: SubscriptionAction,
): Promise<boolean> {
	const limits = await getSubscriptionLimits();
	return limits.enabledActions.includes(action);
}

/**
 * Validate a subscription action against configured limits
 */
export async function validateSubscriptionAction(
	action: SubscriptionAction,
): Promise<{ allowed: boolean; reason?: string }> {
	const limits = await getSubscriptionLimits();

	// Check if action is enabled
	if (!limits.enabledActions.includes(action)) {
		return {
			allowed: false,
			reason: `${actionLabel(action)} is not enabled for this workspace.`,
		};
	}

	// Check daily limits for specific actions
	if (action === "cancel" && limits.dailyMaxCancellations !== null) {
		const dailyCount = await getDailyCancellations();
		if (dailyCount >= limits.dailyMaxCancellations) {
			return {
				allowed: false,
				reason: `Daily cancellation limit of ${limits.dailyMaxCancellations} reached. Current count: ${dailyCount}.`,
			};
		}
	}

	if (action === "pause" && limits.dailyMaxPauses !== null) {
		const dailyCount = await getDailyPauses();
		if (dailyCount >= limits.dailyMaxPauses) {
			return {
				allowed: false,
				reason: `Daily pause limit of ${limits.dailyMaxPauses} reached. Current count: ${dailyCount}.`,
			};
		}
	}

	return { allowed: true };
}

/**
 * Get count of subscription cancellations executed today
 */
async function getDailyCancellations(): Promise<number> {
	const startOfToday = new Date();
	startOfToday.setHours(0, 0, 0, 0);

	const results = await db
		.select({
			count: sql<string>`COUNT(*)`,
		})
		.from(actions)
		.where(
			and(
				eq(actions.type, "manage_subscription"),
				eq(actions.status, "executed"),
				gte(actions.executedAt, startOfToday),
				sql`${actions.executionResult}->>'operation' = 'cancel'`,
			),
		);

	const count = results[0] ? Number(results[0].count) : 0;
	return Number.isFinite(count) ? count : 0;
}

/**
 * Get count of subscription pauses executed today
 */
async function getDailyPauses(): Promise<number> {
	const startOfToday = new Date();
	startOfToday.setHours(0, 0, 0, 0);

	const results = await db
		.select({
			count: sql<string>`COUNT(*)`,
		})
		.from(actions)
		.where(
			and(
				eq(actions.type, "manage_subscription"),
				eq(actions.status, "executed"),
				gte(actions.executedAt, startOfToday),
				sql`${actions.executionResult}->>'operation' = 'pause'`,
			),
		);

	const count = results[0] ? Number(results[0].count) : 0;
	return Number.isFinite(count) ? count : 0;
}

function parseEnabledActions(value: string | undefined): SubscriptionAction[] {
	if (!value?.trim()) return DEFAULT_LIMITS.enabledActions;
	
	const parsed = value.split(",").map(s => s.trim()).filter(Boolean);
	const valid: SubscriptionAction[] = [];
	
	for (const action of parsed) {
		if (isSubscriptionAction(action)) {
			valid.push(action);
		}
	}
	
	return valid.length > 0 ? valid : DEFAULT_LIMITS.enabledActions;
}

function isSubscriptionAction(value: string): value is SubscriptionAction {
	return [
		"cancel",
		"pause",
		"resume",
		"skip_next",
		"delay_next",
		"swap_items",
		"apply_discount",
	].includes(value);
}

function parsePositiveInt(value: unknown): number | null {
	if (typeof value === "number" && value > 0 && Number.isInteger(value)) {
		return value;
	}
	if (typeof value === "string") {
		const parsed = Number(value);
		if (Number.isFinite(parsed) && parsed > 0 && Number.isInteger(parsed)) {
			return parsed;
		}
	}
	return null;
}

function actionLabel(action: SubscriptionAction): string {
	const labels: Record<SubscriptionAction, string> = {
		cancel: "Cancel subscription",
		pause: "Pause subscription",
		resume: "Resume subscription",
		skip_next: "Skip next order",
		delay_next: "Delay next order",
		swap_items: "Swap items",
		apply_discount: "Apply discount",
	};
	return labels[action];
}
