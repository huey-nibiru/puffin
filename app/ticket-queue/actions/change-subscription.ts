"use server";

import { auth } from "@/lib/auth";
import { revalidateTicketView } from "../_shared/ticket-read-cache";
import { formatLongDate } from "../_shared/format";
import type { RechargeSubscriptionSummary } from "../_shared/queue-types";
import { requireTicketEditor } from "../_shared/require-ticket-editor";
import {
	cancelSubscription,
	isPauseMonths,
	isRechargeConfigured,
	listSubscriptionsByEmail,
	pauseSubscription,
	renewSubscription,
	subscriptionPlanName,
	type PauseMonths,
	type RechargeSubscription,
} from "@/lib/recharge/subscriptions";
import { resolveTicketCustomerEmail } from "@/lib/recharge/ticket-customer";
import { syncSubscriptionReplyDraft } from "./select-action";
import { writeTicketRemark } from "./write-ticket-remark";

export type SubscriptionPanelOperation = "pause" | "renew" | "cancel";

export type ChangeSubscriptionResult =
	| {
			ok: true;
			operation: SubscriptionPanelOperation;
			subscriptionId: number;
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
		if (!session?.shopConnected) {
			return { ok: false, error: "You need to sign in to view subscriptions." };
		}
		if (!ticketId.trim()) {
			return { ok: false, error: "Choose a ticket." };
		}
		if (!(await isRechargeConfigured())) {
			return { ok: true, subscriptions: [] };
		}

		const email = await resolveTicketCustomerEmail(ticketId);
		if (!email) return { ok: true, subscriptions: [] };

		const subscriptions = await listSubscriptionsByEmail(email);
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
		subscriptionId: number;
		operation: SubscriptionPanelOperation;
		pauseMonths?: PauseMonths;
	},
): Promise<ChangeSubscriptionResult> {
	try {
		const { session } = await requireTicketEditor(ticketId);
		if (!(await isRechargeConfigured())) {
			return {
				ok: false,
				error:
					"Recharge is not connected, so subscriptions can't be changed yet.",
			};
		}
		if (!Number.isInteger(input.subscriptionId) || input.subscriptionId <= 0) {
			return { ok: false, error: "Choose a subscription." };
		}
		if (!isPanelOperation(input.operation)) {
			return { ok: false, error: "Choose pause, renew, or cancel." };
		}

		const email = await resolveTicketCustomerEmail(ticketId);
		if (!email) {
			return {
				ok: false,
				error: "No customer email to look up this Recharge subscription.",
			};
		}

		const subscriptions = await listSubscriptionsByEmail(email);
		const subscription = subscriptions.find(
			(item) => item.id === input.subscriptionId,
		);
		if (!subscription) {
			return {
				ok: false,
				error: "This Recharge subscription does not belong to this customer.",
			};
		}

		const now = new Date();
		const result = await runOperation(subscription, input);
		if (result.remark) {
			await writeTicketRemark(ticketId, session.user.id, result.remark, now);
			await syncSubscriptionReplyDraft(ticketId, {
				operation: input.operation,
				planName: subscriptionPlanName(result.subscription),
				nextChargeAt: result.subscription.nextChargeAt,
				alreadyCancelled: false,
			});
		}
		revalidateTicketView(ticketId);
		return {
			ok: true,
			operation: input.operation,
			subscriptionId: result.subscription.id,
			planName: subscriptionPlanName(result.subscription),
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
	subscription: RechargeSubscription,
): RechargeSubscriptionSummary {
	return {
		id: subscription.id,
		status: subscription.status,
		productTitle: subscription.productTitle,
		variantTitle: subscription.variantTitle,
		quantity: subscription.quantity,
		price: subscription.price,
		currency: subscription.currency,
		nextChargeAt: subscription.nextChargeAt,
		orderIntervalFrequency: subscription.orderIntervalFrequency,
		orderIntervalUnit: subscription.orderIntervalUnit,
		cancelledAt: subscription.cancelledAt,
	};
}

function isPanelOperation(value: unknown): value is SubscriptionPanelOperation {
	return value === "pause" || value === "renew" || value === "cancel";
}

async function runOperation(
	subscription: RechargeSubscription,
	input: {
		operation: SubscriptionPanelOperation;
		pauseMonths?: PauseMonths;
	},
): Promise<{
	subscription: RechargeSubscription;
	message: string;
	remark: string | null;
}> {
	const plan = subscriptionPlanName(subscription);

	if (input.operation === "pause") {
		const months = isPauseMonths(input.pauseMonths) ? input.pauseMonths : 1;
		const updated = await pauseSubscription({
			subscriptionId: subscription.id,
			months,
		});
		const next = updated.nextChargeAt
			? ` Next charge ${formatLongDate(updated.nextChargeAt)}.`
			: "";
		const message = `Paused ${plan}.${next}`;
		return {
			subscription: updated,
			message,
			remark: `Paused ${plan} in Recharge.${next}`,
		};
	}

	if (input.operation === "renew") {
		const result = await renewSubscription({
			subscriptionId: subscription.id,
		});
		const planName = subscriptionPlanName(result.subscription);
		if (result.alreadyActive) {
			return {
				subscription: result.subscription,
				message: `${planName} is already active in Recharge.`,
				remark: null,
			};
		}
		const next = result.subscription.nextChargeAt
			? ` Next charge ${formatLongDate(result.subscription.nextChargeAt)}.`
			: "";
		return {
			subscription: result.subscription,
			message: `Renewed ${planName}.${next}`,
			remark: `Renewed ${planName} in Recharge.${next}`,
		};
	}

	const result = await cancelSubscription({
		subscriptionId: subscription.id,
		reason: "Cancelled from puffin support",
	});
	const planName = subscriptionPlanName(result.subscription);
	if (result.alreadyCancelled) {
		return {
			subscription: result.subscription,
			message: `${planName} was already cancelled in Recharge.`,
			remark: null,
		};
	}
	return {
		subscription: result.subscription,
		message: `Cancelled ${planName} in Recharge.`,
		remark: `Cancelled ${planName} in Recharge.`,
	};
}
