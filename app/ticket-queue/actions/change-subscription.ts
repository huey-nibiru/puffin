"use server";

import { auth } from "@/lib/auth";
import { revalidateTicketView } from "../_shared/ticket-read-cache";
import { formatLongDate } from "../_shared/format";
import type { RechargeSubscriptionSummary } from "../_shared/queue-types";
import { requireTicketEditor } from "../_shared/require-ticket-editor";
import { resolveTicketCustomerEmail } from "@/lib/recharge/ticket-customer";
import { syncSubscriptionReplyDraft } from "./select-action";
import { writeTicketRemark } from "./write-ticket-remark";
import { findAllSubscriptions, getSubscriptionProvider } from "@/lib/subscriptions/registry";
import type { Subscription, SubscriptionProvider } from "@/lib/subscriptions/types";

export type SubscriptionPanelOperation = "pause" | "renew" | "cancel";

export type ChangeSubscriptionResult =
	| {
			ok: true;
			operation: SubscriptionPanelOperation;
			subscriptionId: string;
			provider: SubscriptionProvider;
			planName: string;
			status: string;
			nextChargeAt: string | null;
			cancelledAt: string | null;
			message: string;
	  }
	| { ok: false; error: string };

export async function loadTicketSubscriptions(
	ticketId: string,
): Promise<
	| { ok: true; subscriptions: RechargeSubscriptionSummary[] }
	| { ok: false; error: string }
> {
	try {
		const session = await auth();
		if (!session?.hasAccess) {
			return { ok: false, error: "You need to sign in to view subscriptions." };
		}
		if (!ticketId.trim()) {
			return { ok: false, error: "Choose a ticket." };
		}

		const email = await resolveTicketCustomerEmail(ticketId);
		if (!email) return { ok: true, subscriptions: [] };

		const subscriptions = await findAllSubscriptions(email);
		return {
			ok: true,
			subscriptions: subscriptions.map(toSummary),
		};
	} catch (error) {
		return {
			ok: false,
			error:
				error instanceof Error
					? error.message
					: "Couldn't load this customer's subscriptions.",
		};
	}
}

export async function changeTicketSubscription(
	ticketId: string,
	input: {
		subscriptionId: string;
		provider: SubscriptionProvider;
		operation: SubscriptionPanelOperation;
		pauseMonths?: 1 | 2 | 3;
	},
): Promise<ChangeSubscriptionResult> {
	try {
		const { session } = await requireTicketEditor(ticketId);
		
		if (!input.subscriptionId?.trim()) {
			return { ok: false, error: "Choose a subscription." };
		}
		if (!isPanelOperation(input.operation)) {
			return { ok: false, error: "Choose pause, renew, or cancel." };
		}

		const email = await resolveTicketCustomerEmail(ticketId);
		if (!email) {
			return {
				ok: false,
				error: "No customer email to look up this subscription.",
			};
		}

		const subscriptions = await findAllSubscriptions(email);
		const subscription = subscriptions.find(
			(item) => item.id === input.subscriptionId && item.provider === input.provider,
		);
		if (!subscription) {
			return {
				ok: false,
				error: "This subscription does not belong to this customer.",
			};
		}

		const now = new Date();
		const result = await runOperation(subscription, input);
		if (result.remark) {
			await writeTicketRemark(ticketId, session.user.id, result.remark, now);
			await syncSubscriptionReplyDraft(ticketId, {
				operation: input.operation,
				planName: planName(result.subscription),
				nextChargeAt: result.subscription.nextChargeAt,
				alreadyCancelled: false,
			});
		}
		revalidateTicketView(ticketId);
		return {
			ok: true,
			operation: input.operation,
			subscriptionId: result.subscription.id,
			provider: result.subscription.provider,
			planName: planName(result.subscription),
			status: result.subscription.status,
			nextChargeAt: result.subscription.nextChargeAt,
			cancelledAt: result.subscription.cancelledAt,
			message: result.message,
		};
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Couldn't update this subscription.";
		if (message === "Unauthorized") {
			return {
				ok: false,
				error: "You need to sign in to change subscriptions.",
			};
		}
		return { ok: false, error: message };
	}
}

function toSummary(
	subscription: Subscription,
): RechargeSubscriptionSummary {
	return {
		id: subscription.id,
		provider: subscription.provider,
		status: subscription.status,
		productTitle: subscription.productTitle,
		variantTitle: subscription.variantTitle,
		quantity: subscription.quantity,
		price: subscription.price,
		currency: subscription.currency,
		nextChargeAt: subscription.nextChargeAt,
		orderIntervalFrequency: subscription.intervalFrequency,
		orderIntervalUnit: subscription.intervalUnit,
		cancelledAt: subscription.cancelledAt,
	};
}

function isPanelOperation(value: unknown): value is SubscriptionPanelOperation {
	return value === "pause" || value === "renew" || value === "cancel";
}

async function runOperation(
	subscription: Subscription,
	input: {
		operation: SubscriptionPanelOperation;
		pauseMonths?: 1 | 2 | 3;
	},
): Promise<{
	subscription: Subscription;
	message: string;
	remark: string | null;
}> {
	const provider = await getSubscriptionProvider(subscription.provider);
	const plan = planName(subscription);
	const providerName = provider.name;

	if (input.operation === "pause") {
		const result = await provider.pause({
			subscriptionId: subscription.id,
			months: input.pauseMonths ?? 1,
		});
		const next = result.subscription.nextChargeAt
			? ` Next charge ${formatLongDate(result.subscription.nextChargeAt)}.`
			: "";
		return {
			subscription: result.subscription,
			message: result.message,
			remark: `Paused ${plan} in ${providerName}.${next}`,
		};
	}

	if (input.operation === "renew") {
		const result = await provider.resume({
			subscriptionId: subscription.id,
		});
		if (result.alreadyInState) {
			return {
				subscription: result.subscription,
				message: result.message,
				remark: null,
			};
		}
		const next = result.subscription.nextChargeAt
			? ` Next charge ${formatLongDate(result.subscription.nextChargeAt)}.`
			: "";
		return {
			subscription: result.subscription,
			message: result.message,
			remark: `Renewed ${plan} in ${providerName}.${next}`,
		};
	}

	const result = await provider.cancel({
		subscriptionId: subscription.id,
		reason: "Cancelled from puffin support",
	});
	if (result.alreadyInState) {
		return {
			subscription: result.subscription,
			message: result.message,
			remark: null,
		};
	}
	return {
		subscription: result.subscription,
		message: result.message,
		remark: `Cancelled ${plan} in ${providerName}.`,
	};
}

function planName(subscription: Subscription): string {
	return [subscription.productTitle, subscription.variantTitle]
		.filter(Boolean)
		.join(" · ");
}
