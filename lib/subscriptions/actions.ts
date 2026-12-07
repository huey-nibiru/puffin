/**
 * Phase 5: Subscription action handlers
 * 
 * Server actions for executing subscription operations with approval flow.
 */

import { db } from "@/db";
import { actions as actionsTable } from "@/db/schema";
import { getSubscriptionProvider } from "./registry";
import { validateSubscriptionAction, getSubscriptionLimits } from "./permissions";
import type {
	SubscriptionProvider,
	SubscriptionAction,
	Subscription,
	SubscriptionActionResult,
} from "./types";

export type ExecuteSubscriptionActionRequest = {
	ticketId: string;
	actionId: string;
	provider: SubscriptionProvider;
	subscriptionId: string;
	action: SubscriptionAction;
	params?: {
		pauseMonths?: 1 | 2 | 3;
		delayDays?: number;
		reason?: string;
		oldVariantId?: string;
		newVariantId?: string;
		discountCode?: string;
		discountPercentage?: number;
		orderCount?: number | null;
	};
};

export type ExecuteSubscriptionActionResponse = {
	success: boolean;
	subscription?: Subscription;
	message: string;
	error?: string;
};

/**
 * Execute a subscription action after approval
 */
export async function executeSubscriptionAction(
	request: ExecuteSubscriptionActionRequest,
): Promise<ExecuteSubscriptionActionResponse> {
	try {
		// Validate action is enabled and within limits
		const validation = await validateSubscriptionAction(request.action);
		if (!validation.allowed) {
			return {
				success: false,
				message: "",
				error: validation.reason ?? "This action is not allowed.",
			};
		}

		// Get the provider
		const provider = await getSubscriptionProvider(request.provider);

		// Check provider supports this action
		if (!provider.supportsAction(request.action)) {
			return {
				success: false,
				message: "",
				error: `${provider.name} does not support ${request.action}.`,
			};
		}

		// Execute the action
		let result: SubscriptionActionResult;

		switch (request.action) {
			case "cancel":
				result = await provider.cancel({
					subscriptionId: request.subscriptionId,
					reason: request.params?.reason,
				});
				break;

			case "pause":
				result = await provider.pause({
					subscriptionId: request.subscriptionId,
					months: request.params?.pauseMonths,
				});
				break;

			case "resume":
				result = await provider.resume({
					subscriptionId: request.subscriptionId,
				});
				break;

			case "skip_next":
				result = await provider.skipNext({
					subscriptionId: request.subscriptionId,
				});
				break;

			case "delay_next":
				if (!request.params?.delayDays) {
					return {
						success: false,
						message: "",
						error: "Delay days required.",
					};
				}
				result = await provider.delayNext({
					subscriptionId: request.subscriptionId,
					delayDays: request.params.delayDays,
				});
				break;

			case "swap_items":
				if (!request.params?.oldVariantId || !request.params?.newVariantId) {
					return {
						success: false,
						message: "",
						error: "Old and new variant IDs required.",
					};
				}
				result = await provider.swapItems({
					subscriptionId: request.subscriptionId,
					oldVariantId: request.params.oldVariantId,
					newVariantId: request.params.newVariantId,
				});
				break;

			case "apply_discount":
				if (!request.params?.discountCode) {
					return {
						success: false,
						message: "",
						error: "Discount code required.",
					};
				}
				result = await provider.applyDiscount({
					subscriptionId: request.subscriptionId,
					discountCode: request.params.discountCode,
					discountPercentage: request.params.discountPercentage,
					orderCount: request.params.orderCount,
				});
				break;

			default:
				return {
					success: false,
					message: "",
					error: `Unknown action: ${request.action}`,
				};
		}

		// Update action status in database
		await db
			.update(actionsTable)
			.set({
				status: "executed",
				executedAt: new Date(),
				executionResult: {
					provider: request.provider,
					action: request.action,
					subscriptionId: request.subscriptionId,
					operation: request.action,
					success: result.success,
					message: result.message,
				},
			})
			.where(actionsTable.id.eq(request.actionId));

		return {
			success: true,
			subscription: result.subscription,
			message: result.message,
		};
	} catch (error) {
		console.error("[subscriptions] Action execution failed:", error);

		// Update action to failed status
		await db
			.update(actionsTable)
			.set({
				status: "failed",
				failureReason: error instanceof Error ? error.message : "Unknown error",
			})
			.where(actionsTable.id.eq(request.actionId));

		return {
			success: false,
			message: "",
			error: error instanceof Error ? error.message : "Failed to execute action.",
		};
	}
}

/**
 * Format subscription details for display
 */
export function formatSubscriptionDetails(subscription: Subscription): string {
	const parts: string[] = [];

	parts.push(`Plan: ${formatPlanName(subscription)}`);
	parts.push(`Status: ${subscription.status}`);
	
	if (subscription.quantity > 1) {
		parts.push(`Quantity: ${subscription.quantity}`);
	}
	
	if (subscription.price) {
		parts.push(`Price: ${formatPrice(subscription.price, subscription.currency)}`);
	}
	
	if (subscription.nextChargeAt) {
		parts.push(`Next charge: ${formatDate(subscription.nextChargeAt)}`);
	}
	
	if (subscription.intervalFrequency && subscription.intervalUnit) {
		parts.push(`Frequency: Every ${subscription.intervalFrequency} ${subscription.intervalUnit}${subscription.intervalFrequency > 1 ? "s" : ""}`);
	}

	return parts.join("\n");
}

function formatPlanName(subscription: Subscription): string {
	return [subscription.productTitle, subscription.variantTitle]
		.filter(Boolean)
		.join(" · ");
}

function formatPrice(amount: number, currency: string): string {
	return new Intl.NumberFormat("en-US", {
		style: "currency",
		currency: currency || "USD",
	}).format(amount);
}

function formatDate(isoDate: string): string {
	const date = new Date(isoDate);
	return date.toLocaleDateString("en-US", {
		year: "numeric",
		month: "long",
		day: "numeric",
	});
}
