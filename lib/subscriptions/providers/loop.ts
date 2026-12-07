/**
 * Phase 5: Loop subscription provider
 * 
 * Loop Returns integration for subscription management.
 * API documentation: https://docs.loopreturns.com/api
 */

import { integrationEnvValue } from "@/lib/integration-env";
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
	SubscriptionStatus,
} from "../types";

const LOOP_API_BASE = "https://api.loopreturns.com/api/v1";

type LoopSubscriptionNode = {
	id: string;
	customer_id: string;
	status: string;
	product_name: string;
	variant_name?: string | null;
	quantity: number;
	price: number;
	currency_code: string;
	next_billing_date?: string | null;
	billing_interval: number;
	billing_interval_unit: string;
	cancelled_at?: string | null;
};

type LoopCustomerNode = {
	id: string;
	email: string;
};

export class LoopProvider implements ISubscriptionProvider {
	readonly provider = "loop" as const;
	readonly name = "Loop";

	async isConfigured(): Promise<boolean> {
		return Boolean(await this.getApiKey());
	}

	async findByEmail(email: string): Promise<Subscription[]> {
		const trimmed = email.trim().toLowerCase();
		if (!trimmed || !(await this.isConfigured())) return [];

		const customer = await this.findCustomerByEmail(trimmed);
		if (!customer) return [];

		const data = await this.request<{
			subscriptions: LoopSubscriptionNode[];
		}>("/subscriptions", {
			query: { customer_id: customer.id },
		});

		return data.subscriptions
			.map((node) => this.toSubscription(node))
			.sort(this.sortSubscriptions);
	}

	async getSubscription(subscriptionId: string): Promise<Subscription | null> {
		if (!subscriptionId.trim()) return null;

		try {
			const data = await this.request<LoopSubscriptionNode>(
				`/subscriptions/${subscriptionId}`,
			);
			return this.toSubscription(data);
		} catch {
			return null;
		}
	}

	supportsAction(action: SubscriptionAction): boolean {
		switch (action) {
			case "cancel":
			case "pause":
			case "resume":
			case "skip_next":
			case "delay_next":
			case "swap_items": // Loop supports swapping
			case "apply_discount":
				return true;
			default:
				return false;
		}
	}

	async cancel(request: CancelSubscriptionRequest): Promise<SubscriptionActionResult> {
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Loop subscription could not be loaded.");
		}

		if (current.status === "cancelled") {
			return {
				success: true,
				subscription: current,
				message: `${this.planName(current)} was already cancelled.`,
				alreadyInState: true,
			};
		}

		const data = await this.request<LoopSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}/cancel`,
			{
				method: "POST",
				body: {
					cancellation_reason: request.reason || "Customer requested cancellation",
				},
			},
		);

		const updated = this.toSubscription(data);

		return {
			success: true,
			subscription: updated,
			message: `Cancelled ${this.planName(updated)}.`,
		};
	}

	async pause(request: PauseSubscriptionRequest): Promise<SubscriptionActionResult> {
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Loop subscription could not be loaded.");
		}

		if (current.status !== "active") {
			throw new Error(
				`This subscription is ${current.status}, so it can't be paused.`,
			);
		}

		const months = request.months ?? 1;
		const data = await this.request<LoopSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}/pause`,
			{
				method: "POST",
				body: {
					pause_months: months,
				},
			},
		);

		const updated = this.toSubscription(data);
		const next = updated.nextChargeAt ? ` Next charge ${this.formatDate(updated.nextChargeAt)}.` : "";

		return {
			success: true,
			subscription: updated,
			message: `Paused ${this.planName(updated)}.${next}`,
		};
	}

	async resume(request: ResumeSubscriptionRequest): Promise<SubscriptionActionResult> {
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Loop subscription could not be loaded.");
		}

		if (current.status === "active") {
			return {
				success: true,
				subscription: current,
				message: `${this.planName(current)} is already active.`,
				alreadyInState: true,
			};
		}

		const data = await this.request<LoopSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}/resume`,
			{
				method: "POST",
			},
		);

		const updated = this.toSubscription(data);
		const next = updated.nextChargeAt ? ` Next charge ${this.formatDate(updated.nextChargeAt)}.` : "";

		return {
			success: true,
			subscription: updated,
			message: `Resumed ${this.planName(updated)}.${next}`,
		};
	}

	async skipNext(request: SkipNextOrderRequest): Promise<SubscriptionActionResult> {
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Loop subscription could not be loaded.");
		}

		const data = await this.request<LoopSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}/skip`,
			{
				method: "POST",
			},
		);

		const updated = this.toSubscription(data);

		return {
			success: true,
			subscription: updated,
			message: `Skipped next order for ${this.planName(updated)}. Next charge ${this.formatDate(updated.nextChargeAt!)}.`,
		};
	}

	async delayNext(request: DelayNextOrderRequest): Promise<SubscriptionActionResult> {
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Loop subscription could not be loaded.");
		}

		const data = await this.request<LoopSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}/delay`,
			{
				method: "POST",
				body: {
					delay_days: request.delayDays,
				},
			},
		);

		const updated = this.toSubscription(data);

		return {
			success: true,
			subscription: updated,
			message: `Delayed ${this.planName(updated)} by ${request.delayDays} days. Next charge ${this.formatDate(updated.nextChargeAt!)}.`,
		};
	}

	async swapItems(request: SwapItemsRequest): Promise<SubscriptionActionResult> {
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Loop subscription could not be loaded.");
		}

		const data = await this.request<LoopSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}/swap`,
			{
				method: "POST",
				body: {
					old_variant_id: request.oldVariantId,
					new_variant_id: request.newVariantId,
				},
			},
		);

		const updated = this.toSubscription(data);

		return {
			success: true,
			subscription: updated,
			message: `Swapped items in ${this.planName(updated)}.`,
		};
	}

	async applyDiscount(request: ApplyDiscountRequest): Promise<SubscriptionActionResult> {
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Loop subscription could not be loaded.");
		}

		await this.request<unknown>(
			`/subscriptions/${request.subscriptionId}/discounts`,
			{
				method: "POST",
				body: {
					discount_code: request.discountCode,
					discount_percentage: request.discountPercentage ?? 10,
					order_count: request.orderCount,
				},
			},
		);

		return {
			success: true,
			subscription: current,
			message: `Applied ${request.discountPercentage ?? 10}% discount to ${this.planName(current)}.`,
		};
	}

	// Private helpers

	private async getApiKey(): Promise<string | null> {
		return await integrationEnvValue("LOOP_API_KEY");
	}

	private async requireApiKey(): Promise<string> {
		const key = await this.getApiKey();
		if (!key) {
			throw new Error(
				"LOOP_API_KEY must be set to use Loop subscriptions.",
			);
		}
		return key;
	}

	private async request<T>(
		path: string,
		options: {
			method?: "GET" | "POST" | "PUT";
			query?: Record<string, string | undefined>;
			body?: Record<string, unknown>;
		} = {},
	): Promise<T> {
		const apiKey = await this.requireApiKey();
		const method = options.method ?? "GET";
		const url = new URL(path, LOOP_API_BASE);
		
		if (options.query) {
			for (const [key, value] of Object.entries(options.query)) {
				if (value == null || value === "") continue;
				url.searchParams.set(key, value);
			}
		}

		const res = await fetch(url, {
			method,
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${apiKey}`,
			},
			body: options.body ? JSON.stringify(options.body) : undefined,
			signal: AbortSignal.timeout(12_000),
		});

		if (!res.ok) {
			const text = await res.text();
			console.error(`[loop] ${method} ${path} failed (${res.status}): ${text}`);
			throw new Error(`Loop request failed (${res.status})`);
		}

		return (await res.json()) as T;
	}

	private async findCustomerByEmail(email: string): Promise<LoopCustomerNode | null> {
		const data = await this.request<{ customers: LoopCustomerNode[] }>(
			"/customers/search",
			{ query: { email } },
		);
		return data.customers?.[0] ?? null;
	}

	private toSubscription(node: LoopSubscriptionNode): Subscription {
		return {
			id: node.id,
			provider: "loop",
			customerId: node.customer_id,
			status: this.normalizeStatus(node.status),
			productTitle: node.product_name || "Subscription",
			variantTitle: node.variant_name || null,
			quantity: node.quantity,
			price: node.price,
			currency: node.currency_code || "USD",
			nextChargeAt: this.toIsoDate(node.next_billing_date),
			intervalFrequency: node.billing_interval,
			intervalUnit: this.normalizeIntervalUnit(node.billing_interval_unit),
			cancelledAt: this.toIsoDate(node.cancelled_at),
		};
	}

	private normalizeStatus(status: string): SubscriptionStatus {
		const lower = status.toLowerCase();
		if (lower === "active") return "active";
		if (lower === "cancelled" || lower === "canceled") return "cancelled";
		if (lower === "expired") return "expired";
		if (lower === "paused") return "paused";
		return "active";
	}

	private normalizeIntervalUnit(unit: string): "day" | "week" | "month" | "year" | null {
		const lower = unit.toLowerCase();
		if (lower === "day" || lower === "days") return "day";
		if (lower === "week" || lower === "weeks") return "week";
		if (lower === "month" || lower === "months") return "month";
		if (lower === "year" || lower === "years") return "year";
		return null;
	}

	private sortSubscriptions(a: Subscription, b: Subscription): number {
		const rank = (status: string) => (status === "active" ? 0 : 1);
		const byStatus = rank(a.status) - rank(b.status);
		if (byStatus !== 0) return byStatus;
		return a.productTitle.localeCompare(b.productTitle);
	}

	private toIsoDate(value: string | null | undefined): string | null {
		if (!value?.trim()) return null;
		const parsed = new Date(value);
		return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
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
