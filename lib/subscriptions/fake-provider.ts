/**
 * Phase 5: Fake subscription provider for testing
 * 
 * Deterministic fake provider that works without real API credentials.
 */

import type {
	ISubscriptionProvider,
	Subscription,
	SubscriptionAction,
	SubscriptionActionResult,
	CancelSubscriptionRequest,
	PauseSubscriptionRequest,
	ResumeSubscriptionRequest,
	SkipNextOrderRequest,
	DelayNextOrderRequest,
	SwapItemsRequest,
	ApplyDiscountRequest,
	SubscriptionProvider,
} from "./types";

type FakeSubscriptionState = {
	subscriptions: Map<string, Subscription>;
	customerEmails: Map<string, string[]>; // email -> subscription IDs
};

const state: FakeSubscriptionState = {
	subscriptions: new Map(),
	customerEmails: new Map(),
};

export class FakeSubscriptionProvider implements ISubscriptionProvider {
	readonly provider: SubscriptionProvider;
	readonly name: string;

	constructor(provider: SubscriptionProvider = "recharge") {
		this.provider = provider;
		this.name = provider.charAt(0).toUpperCase() + provider.slice(1);
	}

	async isConfigured(): Promise<boolean> {
		return true; // Fake provider is always "configured"
	}

	async findByEmail(email: string): Promise<Subscription[]> {
		const trimmed = email.trim().toLowerCase();
		if (!trimmed) return [];

		const ids = state.customerEmails.get(trimmed) ?? [];
		const subscriptions = ids
			.map((id) => state.subscriptions.get(id))
			.filter((s): s is Subscription => s !== undefined);

		return subscriptions.sort(this.sortSubscriptions);
	}

	async getSubscription(subscriptionId: string): Promise<Subscription | null> {
		return state.subscriptions.get(subscriptionId) ?? null;
	}

	supportsAction(action: SubscriptionAction): boolean {
		// Fake provider supports all actions
		return true;
	}

	async cancel(request: CancelSubscriptionRequest): Promise<SubscriptionActionResult> {
		const current = state.subscriptions.get(request.subscriptionId);
		if (!current) {
			throw new Error("This subscription could not be loaded.");
		}

		if (current.status === "cancelled") {
			return {
				success: true,
				subscription: current,
				message: `${this.planName(current)} was already cancelled.`,
				alreadyInState: true,
			};
		}

		const updated: Subscription = {
			...current,
			status: "cancelled",
			cancelledAt: new Date().toISOString(),
		};

		state.subscriptions.set(request.subscriptionId, updated);

		return {
			success: true,
			subscription: updated,
			message: `Cancelled ${this.planName(updated)}.`,
		};
	}

	async pause(request: PauseSubscriptionRequest): Promise<SubscriptionActionResult> {
		const current = state.subscriptions.get(request.subscriptionId);
		if (!current) {
			throw new Error("This subscription could not be loaded.");
		}

		if (current.status !== "active") {
			throw new Error(
				`This subscription is ${current.status}, so it can't be paused.`,
			);
		}

		const months = request.months ?? 1;
		const nextDate = new Date();
		nextDate.setUTCMonth(nextDate.getUTCMonth() + months);

		const updated: Subscription = {
			...current,
			status: "paused",
			nextChargeAt: nextDate.toISOString(),
		};

		state.subscriptions.set(request.subscriptionId, updated);

		const next = ` Next charge ${this.formatDate(updated.nextChargeAt!)}.`;

		return {
			success: true,
			subscription: updated,
			message: `Paused ${this.planName(updated)}.${next}`,
		};
	}

	async resume(request: ResumeSubscriptionRequest): Promise<SubscriptionActionResult> {
		const current = state.subscriptions.get(request.subscriptionId);
		if (!current) {
			throw new Error("This subscription could not be loaded.");
		}

		if (current.status === "active") {
			return {
				success: true,
				subscription: current,
				message: `${this.planName(current)} is already active.`,
				alreadyInState: true,
			};
		}

		const nextDate = new Date();
		nextDate.setUTCDate(nextDate.getUTCDate() + 7); // Next week

		const updated: Subscription = {
			...current,
			status: "active",
			cancelledAt: null,
			nextChargeAt: nextDate.toISOString(),
		};

		state.subscriptions.set(request.subscriptionId, updated);

		const next = ` Next charge ${this.formatDate(updated.nextChargeAt!)}.`;

		return {
			success: true,
			subscription: updated,
			message: `Resumed ${this.planName(updated)}.${next}`,
		};
	}

	async skipNext(request: SkipNextOrderRequest): Promise<SubscriptionActionResult> {
		const current = state.subscriptions.get(request.subscriptionId);
		if (!current) {
			throw new Error("This subscription could not be loaded.");
		}

		if (!current.nextChargeAt || !current.intervalFrequency || !current.intervalUnit) {
			throw new Error("Cannot skip next order - missing schedule information.");
		}

		const nextDate = new Date(current.nextChargeAt);
		switch (current.intervalUnit) {
			case "day":
				nextDate.setUTCDate(nextDate.getUTCDate() + current.intervalFrequency);
				break;
			case "week":
				nextDate.setUTCDate(nextDate.getUTCDate() + (current.intervalFrequency * 7));
				break;
			case "month":
				nextDate.setUTCMonth(nextDate.getUTCMonth() + current.intervalFrequency);
				break;
			case "year":
				nextDate.setUTCFullYear(nextDate.getUTCFullYear() + current.intervalFrequency);
				break;
		}

		const updated: Subscription = {
			...current,
			nextChargeAt: nextDate.toISOString(),
		};

		state.subscriptions.set(request.subscriptionId, updated);

		return {
			success: true,
			subscription: updated,
			message: `Skipped next order for ${this.planName(updated)}. Next charge ${this.formatDate(updated.nextChargeAt!)}.`,
		};
	}

	async delayNext(request: DelayNextOrderRequest): Promise<SubscriptionActionResult> {
		const current = state.subscriptions.get(request.subscriptionId);
		if (!current) {
			throw new Error("This subscription could not be loaded.");
		}

		if (!current.nextChargeAt) {
			throw new Error("Cannot delay next order - no scheduled charge date.");
		}

		const nextDate = new Date(current.nextChargeAt);
		nextDate.setUTCDate(nextDate.getUTCDate() + request.delayDays);

		const updated: Subscription = {
			...current,
			nextChargeAt: nextDate.toISOString(),
		};

		state.subscriptions.set(request.subscriptionId, updated);

		return {
			success: true,
			subscription: updated,
			message: `Delayed ${this.planName(updated)} by ${request.delayDays} days. Next charge ${this.formatDate(updated.nextChargeAt!)}.`,
		};
	}

	async swapItems(request: SwapItemsRequest): Promise<SubscriptionActionResult> {
		const current = state.subscriptions.get(request.subscriptionId);
		if (!current) {
			throw new Error("This subscription could not be loaded.");
		}

		// Just update the metadata to track the swap
		const updated: Subscription = {
			...current,
			metadata: {
				...current.metadata,
				swappedFrom: request.oldVariantId,
				swappedTo: request.newVariantId,
			},
		};

		state.subscriptions.set(request.subscriptionId, updated);

		return {
			success: true,
			subscription: updated,
			message: `Swapped items in ${this.planName(updated)}.`,
		};
	}

	async applyDiscount(request: ApplyDiscountRequest): Promise<SubscriptionActionResult> {
		const current = state.subscriptions.get(request.subscriptionId);
		if (!current) {
			throw new Error("This subscription could not be loaded.");
		}

		// Update metadata to track discount
		const updated: Subscription = {
			...current,
			metadata: {
				...current.metadata,
				discountCode: request.discountCode,
				discountPercentage: request.discountPercentage ?? 10,
				discountOrderCount: request.orderCount,
			},
		};

		state.subscriptions.set(request.subscriptionId, updated);

		return {
			success: true,
			subscription: updated,
			message: `Applied ${request.discountPercentage ?? 10}% discount to ${this.planName(current)}.`,
		};
	}

	// Helper methods

	private sortSubscriptions(a: Subscription, b: Subscription): number {
		const rank = (status: string) => (status === "active" ? 0 : 1);
		const byStatus = rank(a.status) - rank(b.status);
		if (byStatus !== 0) return byStatus;
		return a.productTitle.localeCompare(b.productTitle);
	}

	private planName(subscription: Subscription): string {
		return [subscription.productTitle, subscription.variantTitle]
			.filter(Boolean)
			.join(" · ");
	}

	private formatDate(isoDate: string): string {
		const date = new Date(isoDate);
		return date.toLocaleDateString("en-US", {
			year: "numeric",
			month: "short",
			day: "numeric",
		});
	}
}

/**
 * Create a fake subscription for testing
 */
export function createFakeSubscription(
	email: string,
	overrides: Partial<Subscription> = {},
): Subscription {
	const id = `sub_${Math.random().toString(36).substring(2, 11)}`;
	const nextDate = new Date();
	nextDate.setUTCDate(nextDate.getUTCDate() + 30);

	const subscription: Subscription = {
		id,
		provider: "recharge",
		customerId: `cust_${Math.random().toString(36).substring(2, 11)}`,
		status: "active",
		productTitle: "Coffee Subscription",
		variantTitle: "Medium Roast",
		quantity: 1,
		price: 29.99,
		currency: "USD",
		nextChargeAt: nextDate.toISOString(),
		intervalFrequency: 1,
		intervalUnit: "month",
		cancelledAt: null,
		...overrides,
	};

	// Store it
	state.subscriptions.set(id, subscription);

	const trimmedEmail = email.trim().toLowerCase();
	const existing = state.customerEmails.get(trimmedEmail) ?? [];
	if (!existing.includes(id)) {
		state.customerEmails.set(trimmedEmail, [...existing, id]);
	}

	return subscription;
}

/**
 * Clear all fake subscriptions
 */
export function clearFakeSubscriptions(): void {
	state.subscriptions.clear();
	state.customerEmails.clear();
}

/**
 * Get all fake subscriptions (for testing)
 */
export function getAllFakeSubscriptions(): Subscription[] {
	return Array.from(state.subscriptions.values());
}
