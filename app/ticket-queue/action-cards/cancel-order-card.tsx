"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Check, Loader2, TriangleAlert } from "lucide-react";
import { cn } from "../_shared/cn";
import { formatCurrency } from "../_shared/format";
import { orderDiscountLabel, parseMoneyAmount } from "../_shared/shopify-order";
import { confirmedActionError } from "../_shared/action-types";
import { confirmTicketAction } from "../actions/select-action";
import { useShopifyOrder } from "./use-shopify-order";

type CancelOrderCardProps = {
	ticketId: string;
	actionId: string | null;
	orderId: string | null;
	canEdit: boolean;
	refreshKey?: string | null;
};

export function CancelOrderCard({
	ticketId,
	actionId,
	orderId,
	canEdit,
	refreshKey,
}: CancelOrderCardProps) {
	const router = useRouter();
	const { order, isLoading, error } = useShopifyOrder(orderId, refreshKey);
	const [isPending, startTransition] = useTransition();
	const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
	const [statusMessage, setStatusMessage] = useState<string | null>(null);

	const alreadyCancelled = Boolean(order?.cancelledAt);
	const currency =
		order?.totalPriceSet?.shopMoney.currencyCode ??
		order?.currencyCode ??
		"USD";
	const total = parseMoneyAmount(order?.totalPriceSet?.shopMoney.amount);
	const discountLabel = order ? orderDiscountLabel(order) : null;
	const canSubmit =
		canEdit &&
		Boolean(actionId) &&
		Boolean(orderId) &&
		Boolean(order) &&
		!isPending;

	function submit() {
		if (!canSubmit || !actionId) return;
		setStatus("idle");
		setStatusMessage(null);
		startTransition(async () => {
			try {
				const result = await confirmTicketAction(ticketId, actionId);
				const actionError = confirmedActionError(result);
				if (actionError) {
					setStatus("error");
					setStatusMessage(actionError);
					return;
				}
				setStatus("success");
				const orderName =
					result && typeof result.cancelledOrderName === "string"
						? result.cancelledOrderName
						: (order?.name ?? "the order");
				setStatusMessage(
					result && result.alreadyCancelled === true
						? `${orderName} was already cancelled in Shopify.`
						: `${orderName} cancelled and refunded.`,
				);
				window.dispatchEvent(new Event("puffin:focus-reply"));
				router.refresh();
			} catch (err) {
				setStatus("error");
				setStatusMessage(
					err instanceof Error ? err.message : "Couldn't cancel this order.",
				);
			}
		});
	}

	return (
		<div className="w-full rounded-2xl border border-zinc-200 bg-surface p-4">
			<div className="flex items-start gap-2.5">
				<div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-500">
					<Ban className="h-4 w-4" />
				</div>
				<div className="min-w-0">
					<p className="text-sm font-semibold text-foreground">Cancel order</p>
					<p className="mt-0.5 text-[13px] leading-snug text-zinc-500">
						Cancel the matched Shopify order, restock inventory, and refund the
						original payment method.
					</p>
				</div>
			</div>

			{!orderId ? (
				<p className="mt-4 text-sm text-zinc-500">
					No matching order to cancel.
				</p>
			) : isLoading ? (
				<div className="mt-4 animate-pulse space-y-2">
					<div className="h-16 rounded-lg bg-zinc-100" />
					<div className="h-9 rounded-lg bg-zinc-100" />
				</div>
			) : !order ? (
				<p className="mt-4 text-sm text-zinc-500">
					{error ?? "This Shopify order could not be loaded."}
				</p>
			) : (
				<>
					<div className="mt-4 rounded-lg border border-zinc-200 px-3 py-2.5">
						<div className="flex items-center justify-between gap-3 text-[13px]">
							<span className="font-medium text-zinc-800">{order.name}</span>
							{total != null && (
								<span className="shrink-0 font-bold tabular-nums text-foreground">
									{formatCurrency(total, currency)}
								</span>
							)}
						</div>
						<p className="mt-0.5 text-[12px] text-zinc-500">
							{alreadyCancelled
								? "Already cancelled in Shopify."
								: discountLabel
									? `Full cancel · refund includes ${discountLabel}`
									: "Full cancel · refund + restock"}
						</p>
					</div>

					{alreadyCancelled ? (
						<div className="mt-3 flex items-center gap-2 rounded-lg bg-zinc-50 px-3 py-2">
							<TriangleAlert className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
							<p className="text-[13px] font-medium text-zinc-600">
								This order is already cancelled.
							</p>
						</div>
					) : (
						<div className="mt-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2">
							<TriangleAlert className="h-3.5 w-3.5 shrink-0 text-red-500" />
							<p className="text-[13px] font-medium text-red-700">
								Cancellations are irreversible
							</p>
						</div>
					)}

					{canEdit && (
						<button
							type="button"
							onClick={submit}
							disabled={!canSubmit}
							className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-red-500 px-3 py-2 text-[13px] font-medium text-white transition-colors hover:bg-red-600 disabled:opacity-50">
							{isPending ? (
								<Loader2 className="h-3.5 w-3.5 animate-spin" />
							) : (
								<Check className="h-3.5 w-3.5" />
							)}
							{isPending
								? "Cancelling…"
								: alreadyCancelled
									? "Mark as cancelled"
									: "Cancel order"}
						</button>
					)}
				</>
			)}

			{status !== "idle" && statusMessage && (
				<p
					className={cn(
						"mt-2 text-[13px]",
						status === "success" ? "text-emerald-700" : "text-red-600",
					)}>
					{statusMessage}
				</p>
			)}
		</div>
	);
}
