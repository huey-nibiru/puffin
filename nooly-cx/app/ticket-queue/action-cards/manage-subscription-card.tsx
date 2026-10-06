"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Pause, Repeat, TriangleAlert } from "lucide-react";
import { cn } from "../_shared/cn";
import { formatCurrency, formatLongDate, formatShopifyStatus } from "../_shared/format";
import { confirmedActionError } from "../_shared/action-types";
import {
	confirmTicketAction,
	updateSubscriptionAction,
} from "../actions/select-action";
import type { RechargeSubscriptionSummary } from "../_shared/queue-types";

type Operation = "pause" | "cancel";
type PauseMonths = 1 | 2 | 3;

type ManageSubscriptionCardProps = {
	ticketId: string;
	actionId: string | null;
	subscriptions: RechargeSubscriptionSummary[];
	rechargeConfigured: boolean;
	subscriptionId: number | null;
	operation: Operation | null;
	pauseMonths: PauseMonths | null;
	canEdit: boolean;
};

const PAUSE_OPTIONS: PauseMonths[] = [1, 2, 3];

export function ManageSubscriptionCard({
	ticketId,
	actionId,
	subscriptions,
	rechargeConfigured,
	subscriptionId,
	operation,
	pauseMonths,
	canEdit,
}: ManageSubscriptionCardProps) {
	const router = useRouter();
	const [isPending, startTransition] = useTransition();
	const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
	const [statusMessage, setStatusMessage] = useState<string | null>(null);

	const active = useMemo(
		() => subscriptions.filter((item) => item.status === "active"),
		[subscriptions],
	);
	const defaultId = subscriptionId ?? (active.length === 1 ? active[0]!.id : null);

	const [selectedId, setSelectedId] = useState<number | null>(defaultId);
	const [selectedOperation, setSelectedOperation] = useState<Operation>(
		operation ?? "cancel",
	);
	const [selectedMonths, setSelectedMonths] = useState<PauseMonths>(
		pauseMonths ?? 1,
	);

	useEffect(() => {
		setSelectedId(defaultId);
		setSelectedOperation(operation ?? "cancel");
		setSelectedMonths(pauseMonths ?? 1);
		setStatus("idle");
		setStatusMessage(null);
	}, [ticketId, actionId, defaultId, operation, pauseMonths]);

	const selected = subscriptions.find((item) => item.id === selectedId) ?? null;
	const resumeOn = pauseResumeOn(selectedMonths);
	const canSubmit =
		canEdit &&
		Boolean(actionId) &&
		selected?.status === "active" &&
		!isPending;

	function persist(next: {
		subscriptionId: number;
		operation: Operation;
		pauseMonths: PauseMonths;
	}) {
		if (!actionId || !canEdit) return;
		startTransition(async () => {
			await updateSubscriptionAction(ticketId, actionId, next);
			router.refresh();
		});
	}

	function chooseSubscription(id: number) {
		setSelectedId(id);
		persist({
			subscriptionId: id,
			operation: selectedOperation,
			pauseMonths: selectedMonths,
		});
	}

	function chooseOperation(next: Operation) {
		setSelectedOperation(next);
		if (selectedId == null) return;
		persist({
			subscriptionId: selectedId,
			operation: next,
			pauseMonths: selectedMonths,
		});
	}

	function chooseMonths(months: PauseMonths) {
		setSelectedMonths(months);
		if (selectedId == null) return;
		persist({
			subscriptionId: selectedId,
			operation: selectedOperation,
			pauseMonths: months,
		});
	}

	function submit() {
		if (!canSubmit || !actionId || selectedId == null) return;
		setStatus("idle");
		setStatusMessage(null);
		startTransition(async () => {
			try {
				await updateSubscriptionAction(ticketId, actionId, {
					subscriptionId: selectedId,
					operation: selectedOperation,
					pauseMonths: selectedMonths,
				});
				const result = await confirmTicketAction(ticketId, actionId);
				const actionError = confirmedActionError(result);
				if (actionError) {
					setStatus("error");
					setStatusMessage(actionError);
					return;
				}
				setStatus("success");
				const plan =
					typeof result.planName === "string" && result.planName.trim()
						? result.planName
						: "the subscription";
				if (result.operation === "pause") {
					const next =
						typeof result.nextChargeAt === "string"
							? ` Next charge ${formatLongDate(result.nextChargeAt)}.`
							: "";
					setStatusMessage(`Paused ${plan}.${next}`);
				} else {
					setStatusMessage(
						result.alreadyCancelled === true
							? `${plan} was already cancelled in Recharge.`
							: `Cancelled ${plan} in Recharge.`,
					);
				}
				window.dispatchEvent(new Event("nooly:focus-reply"));
				router.refresh();
			} catch (err) {
				setStatus("error");
				setStatusMessage(
					err instanceof Error
						? err.message
						: "Couldn't update this subscription.",
				);
			}
		});
	}

	return (
		<div className="w-full rounded-2xl border border-zinc-200 bg-surface p-4">
			<div className="flex items-start gap-2.5">
				<div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-500">
					<Repeat className="h-4 w-4" />
				</div>
				<div className="min-w-0">
					<p className="text-sm font-semibold text-foreground">
						Manage subscription
					</p>
					<p className="mt-0.5 text-[13px] leading-snug text-zinc-500">
						Pause or cancel the customer&apos;s Recharge subscription. Pause
						pushes the next charge date; cancel stops future charges.
					</p>
				</div>
			</div>

			{!rechargeConfigured ? (
				<p className="mt-4 text-sm text-zinc-500">
					Add <span className="font-mono">RECHARGE_API_KEY</span> to look up
					and change Recharge subscriptions.
				</p>
			) : subscriptions.length === 0 ? (
				<p className="mt-4 text-sm text-zinc-500">
					This customer does not have a subscription.
				</p>
			) : (
				<>
					<div className="mt-4 space-y-2">
						{subscriptions.map((item) => {
							const isSelected = item.id === selectedId;
							const disabled = item.status !== "active";
							return (
								<button
									key={item.id}
									type="button"
									disabled={!canEdit || disabled || isPending}
									onClick={() => chooseSubscription(item.id)}
									className={cn(
										"w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
										isSelected
											? "border-violet-300 bg-violet-50"
											: "border-zinc-200 bg-surface hover:bg-zinc-50",
										disabled && "cursor-default opacity-60 hover:bg-surface",
									)}>
									<div className="flex items-start justify-between gap-3">
										<div className="min-w-0">
											<p className="text-[13px] font-medium text-zinc-800">
												{subscriptionLabel(item)}
											</p>
											<p className="mt-0.5 text-[12px] text-zinc-500">
												{subscriptionMeta(item)}
											</p>
										</div>
										{item.price != null && (
											<span className="shrink-0 text-[13px] font-bold tabular-nums text-foreground">
												{formatCurrency(item.price, item.currency)}
											</span>
										)}
									</div>
								</button>
							);
						})}
					</div>

					<div className="mt-3 grid grid-cols-2 gap-2">
						<button
							type="button"
							disabled={!canEdit || isPending}
							onClick={() => chooseOperation("pause")}
							className={cn(
								"rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors",
								selectedOperation === "pause"
									? "border-violet-300 bg-violet-50 text-violet-700"
									: "border-zinc-200 text-zinc-600 hover:bg-zinc-50",
							)}>
							Pause
						</button>
						<button
							type="button"
							disabled={!canEdit || isPending}
							onClick={() => chooseOperation("cancel")}
							className={cn(
								"rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors",
								selectedOperation === "cancel"
									? "border-red-200 bg-red-50 text-red-700"
									: "border-zinc-200 text-zinc-600 hover:bg-zinc-50",
							)}>
							Cancel
						</button>
					</div>

					{selectedOperation === "pause" && (
						<div className="mt-3">
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Pause for
							</p>
							<div className="mt-1.5 flex gap-2">
								{PAUSE_OPTIONS.map((months) => (
									<button
										key={months}
										type="button"
										disabled={!canEdit || isPending}
										onClick={() => chooseMonths(months)}
										className={cn(
											"flex-1 rounded-lg border px-2 py-1.5 text-[13px] font-medium transition-colors",
											selectedMonths === months
												? "border-violet-300 bg-violet-50 text-violet-700"
												: "border-zinc-200 text-zinc-600 hover:bg-zinc-50",
										)}>
										{months} {months === 1 ? "month" : "months"}
									</button>
								))}
							</div>
							<p className="mt-2 text-[12px] text-zinc-500">
								Next charge will be {formatLongDate(`${resumeOn}T12:00:00.000Z`)}.
							</p>
						</div>
					)}

					{selectedOperation === "cancel" ? (
						<div className="mt-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2">
							<TriangleAlert className="h-3.5 w-3.5 shrink-0 text-red-500" />
							<p className="text-[13px] font-medium text-red-700">
								Cancellations stop future charges
							</p>
						</div>
					) : (
						<div className="mt-3 flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-2">
							<Pause className="h-3.5 w-3.5 shrink-0 text-violet-500" />
							<p className="text-[13px] font-medium text-violet-700">
								Charges resume on the new next-charge date
							</p>
						</div>
					)}

					{canEdit && (
						<button
							type="button"
							onClick={submit}
							disabled={!canSubmit}
							className={cn(
								"mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium text-white transition-colors disabled:opacity-50",
								selectedOperation === "cancel"
									? "bg-red-500 hover:bg-red-600"
									: "bg-violet-500 hover:bg-violet-600",
							)}>
							{isPending ? (
								<Loader2 className="h-3.5 w-3.5 animate-spin" />
							) : (
								<Check className="h-3.5 w-3.5" />
							)}
							{isPending
								? selectedOperation === "pause"
									? "Pausing…"
									: "Cancelling…"
								: selectedOperation === "pause"
									? `Pause for ${selectedMonths} ${selectedMonths === 1 ? "month" : "months"}`
									: "Cancel subscription"}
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

function subscriptionLabel(item: RechargeSubscriptionSummary): string {
	return [item.productTitle, item.variantTitle].filter(Boolean).join(" · ");
}

function subscriptionMeta(item: RechargeSubscriptionSummary): string {
	const status = formatShopifyStatus(item.status) ?? item.status;
	if (item.status !== "active") return status;
	const cadence =
		item.orderIntervalFrequency && item.orderIntervalUnit
			? `every ${item.orderIntervalFrequency} ${item.orderIntervalUnit}${item.orderIntervalFrequency === 1 ? "" : "s"}`
			: null;
	const next = item.nextChargeAt
		? `next charge ${formatLongDate(item.nextChargeAt)}`
		: null;
	return [status, cadence, next].filter(Boolean).join(" · ");
}

function pauseResumeOn(months: PauseMonths, from: Date = new Date()): string {
	const next = new Date(
		Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, from.getUTCDate()),
	);
	return next.toISOString().slice(0, 10);
}
