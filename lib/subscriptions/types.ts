/**
 * Phase 5: Subscription provider abstraction
 * 
 * Unified interface for Recharge, Loop, Skio, and other subscription platforms.
 */

export type SubscriptionProvider = "recharge" | "loop" | "skio" | "appstle" | "stayai" | "kaching";

export type SubscriptionStatus = "active" | "paused" | "cancelled" | "expired";

export type Subscription = {
	id: string;
	provider: SubscriptionProvider;
	customerId: string;
	status: SubscriptionStatus;
	productTitle: string;
	variantTitle: string | null;
	quantity: number;
	price: number | null;
	currency: string;
	nextChargeAt: string | null;
	intervalFrequency: number | null;
	intervalUnit: "day" | "week" | "month" | "year" | null;
	cancelledAt: string | null;
	metadata?: Record<string, unknown>;
};

export type SubscriptionAction = 
	| "cancel"
	| "pause"
	| "resume"
	| "skip_next"
	| "delay_next"
	| "swap_items"
	| "apply_discount";

export type CancelSubscriptionRequest = {
	subscriptionId: string;
	reason?: string;
};

export type PauseSubscriptionRequest = {
	subscriptionId: string;
	/** How many months to pause (1-3) */
	months?: 1 | 2 | 3;
};

export type ResumeSubscriptionRequest = {
	subscriptionId: string;
};

export type SkipNextOrderRequest = {
	subscriptionId: string;
};

export type DelayNextOrderRequest = {
	subscriptionId: string;
	/** How many days to delay */
	delayDays: number;
};

export type SwapItemsRequest = {
	subscriptionId: string;
	/** Current variant ID to replace */
	oldVariantId: string;
	/** New variant ID to swap in */
	newVariantId: string;
};

export type ApplyDiscountRequest = {
	subscriptionId: string;
	/** Discount code to apply */
	discountCode: string;
	/** Discount percentage (0-100) */
	discountPercentage?: number;
	/** Number of orders to apply discount (null = forever) */
	orderCount?: number | null;
};

export type SubscriptionActionResult = {
	success: boolean;
	subscription: Subscription;
	message: string;
	/** If action was no-op because already in that state */
	alreadyInState?: boolean;
};

/**
 * Base interface for all subscription providers.
 */
export interface ISubscriptionProvider {
	readonly provider: SubscriptionProvider;
	readonly name: string;
	
	/**
	 * Check if this provider is configured for this workspace
	 */
	isConfigured(): Promise<boolean>;
	
	/**
	 * Find subscriptions by customer email
	 */
	findByEmail(email: string): Promise<Subscription[]>;
	
	/**
	 * Get a single subscription by ID
	 */
	getSubscription(subscriptionId: string): Promise<Subscription | null>;
	
	/**
	 * Check which actions this provider supports
	 */
	supportsAction(action: SubscriptionAction): boolean;
	
	/**
	 * Cancel a subscription
	 */
	cancel(request: CancelSubscriptionRequest): Promise<SubscriptionActionResult>;
	
	/**
	 * Pause a subscription (defer next charge)
	 */
	pause(request: PauseSubscriptionRequest): Promise<SubscriptionActionResult>;
	
	/**
	 * Resume/reactivate a cancelled or paused subscription
	 */
	resume(request: ResumeSubscriptionRequest): Promise<SubscriptionActionResult>;
	
	/**
	 * Skip the next order without cancelling
	 */
	skipNext(request: SkipNextOrderRequest): Promise<SubscriptionActionResult>;
	
	/**
	 * Delay the next order by N days
	 */
	delayNext(request: DelayNextOrderRequest): Promise<SubscriptionActionResult>;
	
	/**
	 * Swap product/variant in subscription (if supported)
	 */
	swapItems(request: SwapItemsRequest): Promise<SubscriptionActionResult>;
	
	/**
	 * Apply a retention discount
	 */
	applyDiscount(request: ApplyDiscountRequest): Promise<SubscriptionActionResult>;
}

/**
 * Subscription configuration per workspace
 */
export type SubscriptionConfig = {
	/** Which provider(s) are enabled */
	enabledProviders: SubscriptionProvider[];
	/** Provider-specific credentials */
	providerConfigs: Partial<Record<SubscriptionProvider, Record<string, unknown>>>;
};

/**
 * Limits for subscription actions (like refund limits)
 */
export type SubscriptionActionLimits = {
	/** Require approval for all actions */
	requireApproval: boolean;
	/** Which actions are enabled */
	enabledActions: SubscriptionAction[];
	/** Max number of cancellations per day */
	dailyMaxCancellations: number | null;
	/** Max number of pauses per day */
	dailyMaxPauses: number | null;
};
