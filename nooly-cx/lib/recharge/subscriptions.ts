import { isRechargeConfigured, rechargeRequest } from "./client";

export { isRechargeConfigured };

export type RechargeSubscription = {
	id: number;
	customerId: number;
	status: string;
	productTitle: string;
	variantTitle: string | null;
	quantity: number;
	price: number | null;
	currency: string;
	nextChargeAt: string | null;
	orderIntervalFrequency: number | null;
	orderIntervalUnit: string | null;
	cancelledAt: string | null;
};

export type SubscriptionOperation = "pause" | "cancel";

export const PAUSE_MONTH_OPTIONS = [1, 2, 3] as const;
export type PauseMonths = (typeof PAUSE_MONTH_OPTIONS)[number];

type RechargeCustomerNode = {
	id: number;
	email?: string | null;
};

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

export function isPauseMonths(value: unknown): value is PauseMonths {
	return (
		typeof value === "number" &&
		(PAUSE_MONTH_OPTIONS as readonly number[]).includes(value)
	);
}

export function isSubscriptionOperation(
	value: unknown,
): value is SubscriptionOperation {
	return value === "pause" || value === "cancel";
}

export function subscriptionPlanName(subscription: RechargeSubscription): string {
	return [subscription.productTitle, subscription.variantTitle]
		.filter(Boolean)
		.join(" · ");
}

export function pauseResumeOn(months: PauseMonths, from: Date = new Date()): string {
	const year = from.getUTCFullYear();
	const month = from.getUTCMonth() + months;
	const day = from.getUTCDate();
	const next = new Date(Date.UTC(year, month, day));
	return next.toISOString().slice(0, 10);
}

export async function listSubscriptionsByEmail(
	email: string,
): Promise<RechargeSubscription[]> {
	const trimmed = email.trim().toLowerCase();
	if (!trimmed || !(await isRechargeConfigured())) return [];

	const customer = await findCustomerByEmail(trimmed);
	if (!customer) return [];

	const data = await rechargeRequest<{
		subscriptions?: RechargeSubscriptionNode[];
	}>("/subscriptions", {
		query: { customer_id: customer.id, limit: 50 },
	});

	return (data.subscriptions ?? [])
		.map(toSubscription)
		.sort(sortSubscriptions);
}

export async function getSubscription(
	subscriptionId: number,
): Promise<RechargeSubscription | null> {
	const data = await rechargeRequest<{
		subscription?: RechargeSubscriptionNode | null;
	}>(`/subscriptions/${subscriptionId}`);
	return data.subscription ? toSubscription(data.subscription) : null;
}

export async function pauseSubscription(input: {
	subscriptionId: number;
	months: PauseMonths;
}): Promise<RechargeSubscription> {
	const current = await getSubscription(input.subscriptionId);
	if (!current) {
		throw new Error("This Recharge subscription could not be loaded.");
	}
	if (current.status !== "active") {
		throw new Error(
			`This subscription is ${current.status}, so it can't be paused.`,
		);
	}

	const date = pauseResumeOn(input.months);
	const data = await rechargeRequest<{
		subscription?: RechargeSubscriptionNode | null;
	}>(`/subscriptions/${input.subscriptionId}/set_next_charge_date`, {
		method: "POST",
		body: { date },
	});

	const updated = data.subscription ? toSubscription(data.subscription) : null;
	return (
		updated ?? {
			...current,
			nextChargeAt: toIsoDate(date),
		}
	);
}

/** Reactivate a cancelled or expired subscription so billing resumes. */
export async function renewSubscription(input: {
	subscriptionId: number;
}): Promise<{ subscription: RechargeSubscription; alreadyActive: boolean }> {
	const current = await getSubscription(input.subscriptionId);
	if (!current) {
		throw new Error("This Recharge subscription could not be loaded.");
	}
	if (current.status === "active") {
		return { subscription: current, alreadyActive: true };
	}
	if (current.status !== "cancelled" && current.status !== "expired") {
		throw new Error(
			`This subscription is ${current.status}, so it can't be renewed.`,
		);
	}

	const data = await rechargeRequest<{
		subscription?: RechargeSubscriptionNode | null;
	}>(`/subscriptions/${input.subscriptionId}/activate`, {
		method: "POST",
		body: {},
	});

	return {
		subscription: data.subscription
			? toSubscription(data.subscription)
			: { ...current, status: "active", cancelledAt: null },
		alreadyActive: false,
	};
}

export async function cancelSubscription(input: {
	subscriptionId: number;
	reason?: string;
}): Promise<{ subscription: RechargeSubscription; alreadyCancelled: boolean }> {
	const current = await getSubscription(input.subscriptionId);
	if (!current) {
		throw new Error("This Recharge subscription could not be loaded.");
	}
	if (current.status === "cancelled") {
		return { subscription: current, alreadyCancelled: true };
	}
	if (current.status !== "active") {
		throw new Error(
			`This subscription is ${current.status}, so it can't be cancelled.`,
		);
	}

	const data = await rechargeRequest<{
		subscription?: RechargeSubscriptionNode | null;
	}>(`/subscriptions/${input.subscriptionId}/cancel`, {
		method: "POST",
		body: {
			cancellation_reason: input.reason?.trim() || "Customer requested cancellation",
			send_email: false,
		},
	});

	return {
		subscription: data.subscription
			? toSubscription(data.subscription)
			: { ...current, status: "cancelled" },
		alreadyCancelled: false,
	};
}

async function findCustomerByEmail(
	email: string,
): Promise<RechargeCustomerNode | null> {
	const data = await rechargeRequest<{ customers?: RechargeCustomerNode[] }>(
		"/customers",
		{ query: { email, limit: 1 } },
	);
	return data.customers?.[0] ?? null;
}

function toSubscription(node: RechargeSubscriptionNode): RechargeSubscription {
	const productTitle =
		node.title?.trim() || node.product_title?.trim() || "Subscription";
	return {
		id: node.id,
		customerId: node.customer_id,
		status: node.status,
		productTitle,
		variantTitle: node.variant_title?.trim() || null,
		quantity: typeof node.quantity === "number" ? node.quantity : 1,
		price: parseAmount(node.price),
		currency: node.presentment_currency?.trim() || "USD",
		nextChargeAt: toIsoDate(node.next_charge_scheduled_at),
		orderIntervalFrequency:
			typeof node.order_interval_frequency === "number"
				? node.order_interval_frequency
				: null,
		orderIntervalUnit: node.order_interval_unit?.trim() || null,
		cancelledAt: toIsoDate(node.cancelled_at),
	};
}

function sortSubscriptions(a: RechargeSubscription, b: RechargeSubscription): number {
	const rank = (status: string) => (status === "active" ? 0 : 1);
	const byStatus = rank(a.status) - rank(b.status);
	if (byStatus !== 0) return byStatus;
	return a.productTitle.localeCompare(b.productTitle);
}

function parseAmount(value: string | number | null | undefined): number | null {
	if (value == null || value === "") return null;
	const amount = typeof value === "number" ? value : Number(value);
	return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : null;
}

function toIsoDate(value: string | null | undefined): string | null {
	if (!value?.trim()) return null;
	const trimmed = value.trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
		return `${trimmed}T12:00:00.000Z`;
	}
	const parsed = new Date(trimmed);
	return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
