/**
 * Phase 5: Recharge subscription provider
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

const RECHARGE_API_VERSION = "2021-11";
const RECHARGE_API_BASE = "https://api.rechargeapps.com";

type RechargeSubscriptionNode = {
	id: number;
	customer_id: number;
	status: string;
	title?: string | null;
	product_title?: string | null;
	variant_title?: string | null;
	quantity?: number | null;
	price?: string | number | null;
	presentment_currency?: string | null;
	next_charge_scheduled_at?: string | null;
	order_interval_frequency?: number | null;
	order_interval_unit?: string | null;
	cancelled_at?: string | null;
};

type RechargeCustomerNode = {
	id: number;
	email?: string | null;
};

export class RechargeProvider implements ISubscriptionProvider {
	readonly provider = "recharge" as const;
	readonly name = "Recharge";

	async isConfigured(): Promise<boolean> {
		return Boolean(await this.getApiToken());
	}

	async findByEmail(email: string): Promise<Subscription[]> {
		const trimmed = email.trim().toLowerCase();
		if (!trimmed || !(await this.isConfigured())) return [];

		const customer = await this.findCustomerByEmail(trimmed);
		if (!customer) return [];

		const data = await this.request<{
			subscriptions?: RechargeSubscriptionNode[];
		}>("/subscriptions", {
			query: { customer_id: customer.id, limit: 50 },
		});

		return (data.subscriptions ?? [])
			.map((node) => this.toSubscription(node))
			.sort(this.sortSubscriptions);
	}

	async getSubscription(subscriptionId: string): Promise<Subscription | null> {
		const id = parseInt(subscriptionId, 10);
		if (!Number.isInteger(id) || id <= 0) return null;

		const data = await this.request<{
			subscription?: RechargeSubscriptionNode | null;
		}>(`/subscriptions/${id}`);

		return data.subscription ? this.toSubscription(data.subscription) : null;
	}

	supportsAction(action: SubscriptionAction): boolean {
		// Recharge supports most actions
		switch (action) {
			case "cancel":
			case "pause":
			case "resume":
			case "delay_next":
			case "apply_discount":
				return true;
			case "skip_next":
				return true;
			case "swap_items":
				return false; // Not directly supported by Recharge API
			default:
				return false;
		}
	}

	async cancel(request: CancelSubscriptionRequest): Promise<SubscriptionActionResult> {
		const id = parseInt(request.subscriptionId, 10);
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Recharge subscription could not be loaded.");
		}

		if (current.status === "cancelled") {
			return {
				success: true,
				subscription: current,
				message: `${this.planName(current)} was already cancelled.`,
				alreadyInState: true,
			};
		}

		if (current.status !== "active") {
			throw new Error(
				`This subscription is ${current.status}, so it can't be cancelled.`,
			);
		}

		const data = await this.request<{
			subscription?: RechargeSubscriptionNode | null;
		}>(`/subscriptions/${id}/cancel`, {
			method: "POST",
			body: {
				cancellation_reason: request.reason?.trim() || "Customer requested cancellation",
				send_email: false,
			},
		});

		const updated = data.subscription ? this.toSubscription(data.subscription) : {
			...current,
			status: "cancelled" as const,
		};

		return {
			success: true,
			subscription: updated,
			message: `Cancelled ${this.planName(updated)}.`,
		};
	}

	async pause(request: PauseSubscriptionRequest): Promise<SubscriptionActionResult> {
		const id = parseInt(request.subscriptionId, 10);
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Recharge subscription could not be loaded.");
		}

		if (current.status !== "active") {
			throw new Error(
				`This subscription is ${current.status}, so it can't be paused.`,
			);
		}

		const months = request.months ?? 1;
		const date = this.pauseResumeOn(months);
		
		const data = await this.request<{
			subscription?: RechargeSubscriptionNode | null;
		}>(`/subscriptions/${id}/set_next_charge_date`, {
			method: "POST",
			body: { date },
		});

		const updated = data.subscription ? this.toSubscription(data.subscription) : {
			...current,
			nextChargeAt: this.toIsoDate(date),
		};

		const next = updated.nextChargeAt ? ` Next charge ${this.formatDate(updated.nextChargeAt)}.` : "";

		return {
			success: true,
			subscription: updated,
			message: `Paused ${this.planName(updated)}.${next}`,
		};
	}

	async resume(request: ResumeSubscriptionRequest): Promise<SubscriptionActionResult> {
		const id = parseInt(request.subscriptionId, 10);
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Recharge subscription could not be loaded.");
		}

		if (current.status === "active") {
			return {
				success: true,
				subscription: current,
				message: `${this.planName(current)} is already active.`,
				alreadyInState: true,
			};
		}

		if (current.status !== "cancelled" && current.status !== "expired") {
			throw new Error(
				`This subscription is ${current.status}, so it can't be resumed.`,
			);
		}

		const data = await this.request<{
			subscription?: RechargeSubscriptionNode | null;
		}>(`/subscriptions/${id}/activate`, {
			method: "POST",
			body: {},
		});

		const updated = data.subscription ? this.toSubscription(data.subscription) : {
			...current,
			status: "active" as const,
			cancelledAt: null,
		};

		const next = updated.nextChargeAt ? ` Next charge ${this.formatDate(updated.nextChargeAt)}.` : "";

		return {
			success: true,
			subscription: updated,
			message: `Resumed ${this.planName(updated)}.${next}`,
		};
	}

	async skipNext(request: SkipNextOrderRequest): Promise<SubscriptionActionResult> {
		const id = parseInt(request.subscriptionId, 10);
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Recharge subscription could not be loaded.");
		}

		if (!current.nextChargeAt || !current.intervalFrequency || !current.intervalUnit) {
			throw new Error("Cannot skip next order - missing schedule information.");
		}

		// Calculate next charge date after the one we're skipping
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

		const dateStr = nextDate.toISOString().slice(0, 10);
		
		const data = await this.request<{
			subscription?: RechargeSubscriptionNode | null;
		}>(`/subscriptions/${id}/set_next_charge_date`, {
			method: "POST",
			body: { date: dateStr },
		});

		const updated = data.subscription ? this.toSubscription(data.subscription) : {
			...current,
			nextChargeAt: this.toIsoDate(dateStr),
		};

		return {
			success: true,
			subscription: updated,
			message: `Skipped next order for ${this.planName(updated)}. Next charge ${this.formatDate(updated.nextChargeAt!)}.`,
		};
	}

	async delayNext(request: DelayNextOrderRequest): Promise<SubscriptionActionResult> {
		const id = parseInt(request.subscriptionId, 10);
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Recharge subscription could not be loaded.");
		}

		if (!current.nextChargeAt) {
			throw new Error("Cannot delay next order - no scheduled charge date.");
		}

		const nextDate = new Date(current.nextChargeAt);
		nextDate.setUTCDate(nextDate.getUTCDate() + request.delayDays);
		const dateStr = nextDate.toISOString().slice(0, 10);

		const data = await this.request<{
			subscription?: RechargeSubscriptionNode | null;
		}>(`/subscriptions/${id}/set_next_charge_date`, {
			method: "POST",
			body: { date: dateStr },
		});

		const updated = data.subscription ? this.toSubscription(data.subscription) : {
			...current,
			nextChargeAt: this.toIsoDate(dateStr),
		};

		return {
			success: true,
			subscription: updated,
			message: `Delayed ${this.planName(updated)} by ${request.delayDays} days. Next charge ${this.formatDate(updated.nextChargeAt!)}.`,
		};
	}

	async swapItems(_request: SwapItemsRequest): Promise<SubscriptionActionResult> {
		throw new Error("Item swapping is not supported by the Recharge API.");
	}

	async applyDiscount(request: ApplyDiscountRequest): Promise<SubscriptionActionResult> {
		const id = parseInt(request.subscriptionId, 10);
		const current = await this.getSubscription(request.subscriptionId);
		if (!current) {
			throw new Error("This Recharge subscription could not be loaded.");
		}

		// Use Recharge discount API
		const data = await this.request<{
			discount?: unknown;
		}>(`/subscriptions/${id}/discounts`, {
			method: "POST",
			body: {
				value: request.discountPercentage ?? 10,
				value_type: "percentage",
				applies_to_id: id,
			},
		});

		return {
			success: true,
			subscription: current,
			message: `Applied ${request.discountPercentage ?? 10}% discount to ${this.planName(current)}.`,
		};
	}

	// Private helpers

	private async getApiToken(): Promise<string | null> {
		return (
			(await integrationEnvValue("RECHARGE_API_KEY")) ||
			(await integrationEnvValue("RECHARGE_API_TOKEN"))
		);
	}

	private async requireApiToken(): Promise<string> {
		const token = await this.getApiToken();
		if (!token) {
			throw new Error(
				"RECHARGE_API_KEY must be set to use Recharge subscriptions.",
			);
		}
		return token;
	}

	private async request<T>(
		path: string,
		options: {
			method?: "GET" | "POST" | "PUT";
			query?: Record<string, string | number | undefined>;
			body?: Record<string, unknown>;
		} = {},
	): Promise<T> {
		const token = await this.requireApiToken();
		const method = options.method ?? "GET";
		const url = new URL(path, RECHARGE_API_BASE);
		
		if (options.query) {
			for (const [key, value] of Object.entries(options.query)) {
				if (value == null || value === "") continue;
				url.searchParams.set(key, String(value));
			}
		}

		const res = await fetch(url, {
			method,
			headers: {
				Accept: "application/json",
				"Content-Type": "application/json",
				"X-Recharge-Access-Token": token,
				"X-Recharge-Version": RECHARGE_API_VERSION,
			},
			body: options.body ? JSON.stringify(options.body) : undefined,
			signal: AbortSignal.timeout(12_000),
		});

		if (!res.ok) {
			const text = await res.text();
			console.error(`[recharge] ${method} ${path} failed (${res.status}): ${text}`);
			throw new Error(`Recharge request failed (${res.status})`);
		}

		if (res.status === 204) {
			return {} as T;
		}

		return (await res.json()) as T;
	}

	private async findCustomerByEmail(email: string): Promise<RechargeCustomerNode | null> {
		const data = await this.request<{ customers?: RechargeCustomerNode[] }>(
			"/customers",
			{ query: { email, limit: 1 } },
		);
		return data.customers?.[0] ?? null;
	}

	private toSubscription(node: RechargeSubscriptionNode): Subscription {
		const productTitle = node.title?.trim() || node.product_title?.trim() || "Subscription";
		return {
			id: String(node.id),
			provider: "recharge",
			customerId: String(node.customer_id),
			status: this.normalizeStatus(node.status),
			productTitle,
			variantTitle: node.variant_title?.trim() || null,
			quantity: typeof node.quantity === "number" ? node.quantity : 1,
			price: this.parseAmount(node.price),
			currency: node.presentment_currency?.trim() || "USD",
			nextChargeAt: this.toIsoDate(node.next_charge_scheduled_at),
			intervalFrequency: typeof node.order_interval_frequency === "number" ? node.order_interval_frequency : null,
			intervalUnit: this.normalizeIntervalUnit(node.order_interval_unit),
			cancelledAt: this.toIsoDate(node.cancelled_at),
		};
	}

	private normalizeStatus(status: string): SubscriptionStatus {
		const lower = status.toLowerCase();
		if (lower === "active") return "active";
		if (lower === "cancelled") return "cancelled";
		if (lower === "expired") return "expired";
		if (lower === "paused") return "paused";
		return "active"; // Default
	}

	private normalizeIntervalUnit(unit: string | null | undefined): "day" | "week" | "month" | "year" | null {
		if (!unit) return null;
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

	private parseAmount(value: string | number | null | undefined): number | null {
		if (value == null || value === "") return null;
		const amount = typeof value === "number" ? value : Number(value);
		return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : null;
	}

	private toIsoDate(value: string | null | undefined): string | null {
		if (!value?.trim()) return null;
		const trimmed = value.trim();
		if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
			return `${trimmed}T12:00:00.000Z`;
		}
		const parsed = new Date(trimmed);
		return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
	}

	private pauseResumeOn(months: 1 | 2 | 3, from: Date = new Date()): string {
		const year = from.getUTCFullYear();
		const month = from.getUTCMonth() + months;
		const day = from.getUTCDate();
		const next = new Date(Date.UTC(year, month, day));
		return next.toISOString().slice(0, 10);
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
