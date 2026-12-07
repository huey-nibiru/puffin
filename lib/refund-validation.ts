import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { actions } from "@/db/schema";
import { getRefundLimits } from "./action-permissions";

export type RefundValidationResult = {
	allowed: boolean;
	reason?: string;
	limits?: {
		maxPercentage?: number;
		maxAmount?: number;
		dailyMaxAmount?: number;
		dailyMaxCount?: number;
		dailyUsedAmount?: number;
		dailyUsedCount?: number;
	};
};

/**
 * Validate a refund against configured limits.
 * Returns whether the refund is allowed and why if not.
 */
export async function validateRefund(
	refundAmount: number,
	orderTotal: number | null,
): Promise<RefundValidationResult> {
	const limits = await getRefundLimits();
	
	// Check percentage limit
	if (limits.maxPercentage !== null && orderTotal !== null && orderTotal > 0) {
		const percentage = (refundAmount / orderTotal) * 100;
		if (percentage > limits.maxPercentage) {
			return {
				allowed: false,
				reason: `Refund of ${formatPercentage(percentage)} exceeds maximum allowed percentage of ${formatPercentage(limits.maxPercentage)}.`,
				limits: { maxPercentage: limits.maxPercentage },
			};
		}
	}

	// Check per-refund amount limit
	if (limits.maxAmount !== null && refundAmount > limits.maxAmount) {
		return {
			allowed: false,
			reason: `Refund amount of ${formatCurrency(refundAmount)} exceeds maximum allowed amount of ${formatCurrency(limits.maxAmount)} per refund.`,
			limits: { maxAmount: limits.maxAmount },
		};
	}

	// Check daily limits
	const { dailyAmount, dailyCount } = await getDailyRefundUsage();

	if (limits.dailyMaxAmount !== null) {
		const newDailyTotal = dailyAmount + refundAmount;
		if (newDailyTotal > limits.dailyMaxAmount) {
			return {
				allowed: false,
				reason: `This refund would bring today's total to ${formatCurrency(newDailyTotal)}, exceeding the daily limit of ${formatCurrency(limits.dailyMaxAmount)}. Current daily total: ${formatCurrency(dailyAmount)}.`,
				limits: {
					dailyMaxAmount: limits.dailyMaxAmount,
					dailyUsedAmount: dailyAmount,
				},
			};
		}
	}

	if (limits.dailyMaxCount !== null) {
		const newDailyCount = dailyCount + 1;
		if (newDailyCount > limits.dailyMaxCount) {
			return {
				allowed: false,
				reason: `This would be refund #${newDailyCount} today, exceeding the daily limit of ${limits.dailyMaxCount} refunds.`,
				limits: {
					dailyMaxCount: limits.dailyMaxCount,
					dailyUsedCount: dailyCount,
				},
			};
		}
	}

	return { allowed: true };
}

/**
 * Get total refund amount and count executed today.
 */
async function getDailyRefundUsage(): Promise<{
	dailyAmount: number;
	dailyCount: number;
}> {
	const startOfToday = new Date();
	startOfToday.setHours(0, 0, 0, 0);

	const results = await db
		.select({
			totalAmount: sql<string>`COALESCE(SUM(CAST((${actions.executionResult}->>'refundAmount') AS NUMERIC)), 0)`,
			count: sql<string>`COUNT(*)`,
		})
		.from(actions)
		.where(
			and(
				eq(actions.type, "issue_refund"),
				eq(actions.status, "executed"),
				gte(actions.executedAt, startOfToday),
			),
		);

	const result = results[0];
	const dailyAmount = result ? Number(result.totalAmount) : 0;
	const dailyCount = result ? Number(result.count) : 0;

	return {
		dailyAmount: Number.isFinite(dailyAmount) ? dailyAmount : 0,
		dailyCount: Number.isFinite(dailyCount) ? dailyCount : 0,
	};
}

function formatCurrency(amount: number): string {
	return `$${amount.toFixed(2)}`;
}

function formatPercentage(percentage: number): string {
	return `${percentage.toFixed(1)}%`;
}

/**
 * Check if a proposed refund is within limits and return user-friendly message.
 */
export async function checkRefundLimits(
	refundAmount: number,
	orderTotal: number | null,
): Promise<{ ok: true } | { ok: false; message: string }> {
	const validation = await validateRefund(refundAmount, orderTotal);
	
	if (validation.allowed) {
		return { ok: true };
	}

	return {
		ok: false,
		message: validation.reason ?? "Refund exceeds configured limits.",
	};
}
