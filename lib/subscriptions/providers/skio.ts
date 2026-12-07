/**
 * Phase 5: Skio subscription provider
 * 
 * Skio subscriptions integration.
 * API documentation: https://developer.skio.com/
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

const SKIO_API_BASE = "https://api.skio.com/v1";

type SkioSubscriptionNode = {
	id: string;
	customerId: string;
	status: string;
	productName: string;
	variantName?: string | null;
	quantity: number;
	price: number;
	currencyCode: string;
	nextOrderDate?: string | null;
	orderInterval: number;
	orderIntervalUnit: string;
	canceledAt?: string | null;
};

type SkioCustomerNode = {
	id: string;
	email: string;
};

export class SkioProvider implements ISubscriptionProvider {
	readonly provider = "skio" as const;
	readonly name = "Skio";

	async isConfigured(): Promise<boolean> {
		return Boolean(await this.getApiKey());
	}

	async findByEmail(email: string): Promise<Subscription[]> {
		const trimmed = email.trim().toLowerCase();
		if (!trimmed || !(await this.isConfigured())) return [];

		const customer = await this.findCustomerByEmail(trimmed);
		if (!customer) return [];

		const data = await this.request<{
			subscriptions: SkioSubscriptionNode[];
		}>(`/customers/${customer.id}/subscriptions`);

		return data.subscriptions
			.map((node) => this.toSubscription(node))
			.sort(this.sortSubscriptions);
	}

	async getSubscription(subscriptionId: string): Promise<Subscription | null> {
		if (!subscriptionId.trim()) return null;

		try {
			const data = await this.request<SkioSubscriptionNode>(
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
			case "swap_items":
			case "apply_discount":
				return true;
			default:
				return false;
		}
	}

	async cancel(request: CancelSubscriptionRequest): Promise<SubscriptionActionResult> {
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Skio subscription could not be loaded.");
		}

		if (current.status === "cancelled") {
			return {
				success: true,
				subscription: current,
				message: `${this.planName(current)} was already cancelled.`,
				alreadyInState: true,
			};
		}

		const data = await this.request<SkioSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}`,
			{
				method: "PUT",
				body: {
					status: "canceled",
					cancellationReason: request.reason || "Customer requested cancellation",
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
			throw new Error("This Skio subscription could not be loaded.");
		}

		if (current.status !== "active") {
			throw new Error(
				`This subscription is ${current.status}, so it can't be paused.`,
			);
		}

		const months = request.months ?? 1;
		const data = await this.request<SkioSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}`,
			{
				method: "PUT",
				body: {
					status: "paused",
					pauseDurationMonths: months,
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
			throw new Error("This Skio subscription could not be loaded.");
		}

		if (current.status === "active") {
			return {
				success: true,
				subscription: current,
				message: `${this.planName(current)} is already active.`,
				alreadyInState: true,
			};
		}

		const data = await this.request<SkioSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}`,
			{
				method: "PUT",
				body: {
					status: "active",
				},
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
			throw new Error("This Skio subscription could not be loaded.");
		}

		const data = await this.request<SkioSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}/skip-next`,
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
			throw new Error("This Skio subscription could not be loaded.");
		}

		if (!current.nextChargeAt) {
			throw new Error("Cannot delay - no scheduled charge date.");
		}

		const nextDate = new Date(current.nextChargeAt);
		nextDate.setUTCDate(nextDate.getUTCDate() + request.delayDays);

		const data = await this.request<SkioSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}`,
			{
				method: "PUT",
				body: {
					nextOrderDate: nextDate.toISOString(),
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
			throw new Error("This Skio subscription could not be loaded.");
		}

		const data = await this.request<SkioSubscriptionNode>(
			`/subscriptions/${request.subscriptionId}/swap-product`,
			{
				method: "POST",
				body: {
					oldVariantId: request.oldVariantId,
					newVariantId: request.newVariantId,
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
			throw new Error("This Skio subscription could not be loaded.");
		}

		await this.request<unknown>(
			`/subscriptions/${request.subscriptionId}/discounts`,
			{
				method: "POST",
				body: {
					code: request.discountCode,
					percentage: request.discountPercentage ?? 10,
					cycles: request.orderCount,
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
		return await integrationEnvValue("SKIO_API_KEY");
	}

	private async requireApiKey(): Promise<string> {
		const key = await this.getApiKey();
		if (!key) {
			throw new Error(
				"SKIO_API_KEY must be set to use Skio subscriptions.",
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
		const url = new URL(path, SKIO_API_BASE);
		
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
				"X-Skio-Api-Key": apiKey,
			},
			body: options.body ? JSON.stringify(options.body) : undefined,
			signal: AbortSignal.timeout(12_000),
		});

		if (!res.ok) {
			const text = await res.text();
			console.error(`[skio] ${method} ${path} failed (${res.status}): ${text}`);
			throw new Error(`Skio request failed (${res.status})`);
		}

		return (await res.json()) as T;
	}

	private async findCustomerByEmail(email: string): Promise<SkioCustomerNode | null> {
		const data = await this.request<{ customers: SkioCustomerNode[] }>(
			"/customers",
			{ query: { email } },
		);
		return data.customers?.[0] ?? null;
	}

	private toSubscription(node: SkioSubscriptionNode): Subscription {
		return {
			id: node.id,
			provider: "skio",
			customerId: node.customerId,
			status: this.normalizeStatus(node.status),
			productTitle: node.productName || "Subscription",
			variantTitle: node.variantName || null,
			quantity: node.quantity,
			price: node.price,
			currency: node.currencyCode || "USD",
			nextChargeAt: this.toIsoDate(node.nextOrderDate),
			intervalFrequency: node.orderInterval,
			intervalUnit: this.normalizeIntervalUnit(node.orderIntervalUnit),
			cancelledAt: this.toIsoDate(node.canceledAt),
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
