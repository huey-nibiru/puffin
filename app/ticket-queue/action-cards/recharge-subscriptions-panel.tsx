"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Pause, RefreshCw, TriangleAlert } from "lucide-react";
import {
	changeTicketSubscription,
	loadTicketSubscriptions,
} from "../actions/change-subscription";
import { cn } from "../_shared/cn";
import { formatCurrency, formatLongDate, formatShopifyStatus } from "../_shared/format";
import type { RechargeSubscriptionSummary } from "../_shared/queue-types";

type Operation = "pause" | "renew" | "cancel";
type PauseMonths = 1 | 2 | 3;

type RechargeSubscriptionsPanelProps = {
	ticketId: string;
	subscriptions: RechargeSubscriptionSummary[];
	customerName: string | null;
	customerEmail: string;
	canEdit: boolean;
};

const PAUSE_OPTIONS: PauseMonths[] = [1, 2, 3];

export function RechargeSubscriptionsPanel({
	ticketId,
	subscriptions,
	customerName,
	customerEmail,
	canEdit,
}: RechargeSubscriptionsPanelProps) {
	const router = useRouter();
	const [isPending, startTransition] = useTransition();
	const [live, setLive] = useState<RechargeSubscriptionSummary[] | null>(null);
	const [loading, setLoading] = useState(true);
	const [overrides, setOverrides] = useState<
		Record<number, RechargeSubscriptionSummary>
	>({});
	const [selectedId, setSelectedId] = useState<number | null>(null);
	const [operation, setOperation] = useState<Operation | null>(null);
	const [pauseMonths, setPauseMonths] = useState<PauseMonths>(1);
	const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
	const [statusMessage, setStatusMessage] = useState<string | null>(null);

	const items = useMemo(
		() => (live ?? subscriptions).map((item) => overrides[item.id] ?? item),
		[live, subscriptions, overrides],
	);
	const defaultId = useMemo(() => {
		const active = items.find((item) => normalizeStatus(item.status) === "active");
		return (active ?? items[0])?.id ?? null;
	}, [items]);
	const resolvedId =
		selectedId != null && items.some((item) => item.id === selectedId)
			? selectedId
			: defaultId;
	const selected = items.find((item) => item.id === resolvedId) ?? null;
	const selectedStatus = selected ? normalizeStatus(selected.status) : null;
	const canPause = selectedStatus === "active";
	const canRenew = selectedStatus === "cancelled" || selectedStatus === "expired";
	const canCancel = selectedStatus === "active";
	const resumeOn = pauseResumeOn(pauseMonths);
	const canSubmit =
		canEdit &&
		selected != null &&
		operation != null &&
		!isPending &&
		((operation === "pause" && canPause) ||
			(operation === "renew" && canRenew) ||
			(operation === "cancel" && canCancel));

	useEffect(() => {
		let cancelled = false;
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setLive(null);
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setLoading(true);
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setOverrides({});
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setSelectedId(null);
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setOperation(null);
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setPauseMonths(1);
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setStatus("idle");
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setStatusMessage(null);

		void loadTicketSubscriptions(ticketId).then((result) => {
			if (cancelled) return;
			setLoading(false);
			if (!result.ok) {
				setStatus("error");
				setStatusMessage(result.error);
				return;
			}
			setLive(result.subscriptions);
		});

		return () => {
			cancelled = true;
		};
	}, [ticketId]);

	function chooseSubscription(id: number) {
		setSelectedId(id);
		setOperation(null);
		setStatus("idle");
		setStatusMessage(null);
	}

	function submit() {
		if (!canSubmit || resolvedId == null || operation == null) return;
		setStatus("idle");
		setStatusMessage(null);
		startTransition(async () => {
			const result = await changeTicketSubscription(ticketId, {
				subscriptionId: resolvedId,
				operation,
				pauseMonths: operation === "pause" ? pauseMonths : undefined,
			});
			if (!result.ok) {
				setStatus("error");
				setStatusMessage(result.error);
				return;
			}
			setOverrides((current) => {
				const source = live ?? subscriptions;
				const existing =
					source.find((item) => item.id === result.subscriptionId) ??
					current[result.subscriptionId];
				if (!existing) return current;
				const next = {
					...existing,
					status: result.status,
					nextChargeAt: result.nextChargeAt,
					cancelledAt: result.cancelledAt,
				};
				return { ...current, [result.subscriptionId]: next };
			});
			setOperation(null);
			setStatus("success");
			setStatusMessage(result.message);
			router.refresh();
		});
	}

	const countLabel =
		loading && items.length === 0
			? "Loading"
			: items.length === 1
				? "1 subscription"
				: `${items.length} subscriptions`;

	return (
		<div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
			<div className="flex items-start justify-between gap-2">
				<div className="min-w-0">
					<h2 className="truncate text-base font-semibold tracking-tight text-foreground">
						Recharge
					</h2>
					<p className="mt-1 truncate text-[13px] text-zinc-500">
						{(customerName ?? customerEmail) || "No customer"}
					</p>
				</div>
				<span className="shrink-0 rounded-md border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-500">
					{countLabel}
				</span>
			</div>

			{loading && items.length === 0 ? (
				<p className="mt-8 text-center text-sm text-zinc-400">
					Looking up subscriptions…
				</p>
			) : items.length === 0 ? (
				<p className="mt-8 text-center text-sm text-zinc-400">
					This customer does not have a Recharge subscription.
				</p>
			) : (
				<ul className="mt-4 space-y-2">
					{items.map((item) => {
						const isSelected = item.id === resolvedId;
						return (
							<li key={item.id}>
								<button
									type="button"
									aria-pressed={isSelected}
									onClick={() => chooseSubscription(item.id)}
									className={cn(
										"w-full rounded-xl border px-3 py-3 text-left transition-colors",
										isSelected
											? "border-violet-300 bg-violet-50"
											: "border-zinc-200 bg-surface hover:bg-zinc-50",
									)}>
									<SubscriptionSummary item={item} />
								</button>
							</li>
						);
					})}
				</ul>
			)}

			{selected && canEdit && (
				<div className="mt-4">
					<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						Change subscription
					</p>
					<div className="mt-1.5 grid grid-cols-3 gap-2">
						<OperationButton
							label="Pause"
							selected={operation === "pause"}
							disabled={!canPause || isPending}
							onClick={() => setOperation("pause")}
						/>
						<OperationButton
							label="Renew"
							selected={operation === "renew"}
							disabled={!canRenew || isPending}
							onClick={() => setOperation("renew")}
						/>
						<OperationButton
							label="Cancel"
							selected={operation === "cancel"}
							disabled={!canCancel || isPending}
							tone="danger"
							onClick={() => setOperation("cancel")}
						/>
					</div>

					{operation === "pause" && (
						<div className="mt-3">
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Pause for
							</p>
							<div className="mt-1.5 flex gap-2">
								{PAUSE_OPTIONS.map((months) => (
									<button
										key={months}
										type="button"
										disabled={isPending}
										onClick={() => setPauseMonths(months)}
										className={cn(
											"flex-1 rounded-lg border px-2 py-1.5 text-[13px] font-medium transition-colors",
											pauseMonths === months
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

					{operation === "pause" && (
						<Notice tone="pause">
							Charges resume on the new next-charge date
						</Notice>
					)}
					{operation === "renew" && (
						<Notice tone="renew">
							Renew starts billing again on this subscription
						</Notice>
					)}
					{operation === "cancel" && (
						<Notice tone="cancel">Cancellations stop future charges</Notice>
					)}

					{operation && (
						<button
							type="button"
							onClick={submit}
							disabled={!canSubmit}
							className={cn(
								"mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium text-white transition-colors disabled:opacity-50",
								operation === "cancel"
									? "bg-red-500 hover:bg-red-600"
									: "bg-violet-500 hover:bg-violet-600",
							)}>
							{isPending ? (
								<Loader2 className="h-3.5 w-3.5 animate-spin" />
							) : operation === "renew" ? (
								<RefreshCw className="h-3.5 w-3.5" />
							) : operation === "pause" ? (
								<Pause className="h-3.5 w-3.5" />
							) : (
								<Check className="h-3.5 w-3.5" />
							)}
							{isPending
								? pendingLabel(operation)
								: confirmLabel(operation, pauseMonths)}
						</button>
					)}
				</div>
			)}

			{selected && !canEdit && (
				<p className="mt-4 text-[13px] text-zinc-500">
					Assign this ticket to pause, renew, or cancel the subscription.
				</p>
			)}

			{status !== "idle" && statusMessage && (
				<p
					className={cn(
						"mt-3 text-[13px]",
						status === "success" ? "text-emerald-700" : "text-red-600",
					)}>
					{statusMessage}
				</p>
			)}
		</div>
	);
}

function SubscriptionSummary({ item }: { item: RechargeSubscriptionSummary }) {
	const status = normalizeStatus(item.status);
	const statusLabel = formatShopifyStatus(status) ?? status;
	return (
		<>
			<div className="flex items-start justify-between gap-2">
				<div className="min-w-0">
					<p className="truncate text-[13px] font-semibold text-foreground">
						{subscriptionLabel(item)}
					</p>
					<p className="mt-0.5 text-[12px] text-zinc-500">{subscriptionMeta(item)}</p>
				</div>
				{item.price != null && (
					<p className="shrink-0 text-[13px] font-medium text-foreground">
						{formatCurrency(item.price, item.currency)}
					</p>
				)}
			</div>
			<div className="mt-2">
				<span
					className={cn(
						"inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase",
						statusPillClass(status),
					)}>
					{statusLabel}
				</span>
			</div>
		</>
	);
}

function OperationButton({
	label,
	selected,
	disabled,
	tone = "default",
	onClick,
}: {
	label: string;
	selected: boolean;
	disabled: boolean;
	tone?: "default" | "danger";
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={onClick}
			className={cn(
				"rounded-lg border px-2 py-2 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
				selected
					? tone === "danger"
						? "border-red-200 bg-red-50 text-red-700"
						: "border-violet-300 bg-violet-50 text-violet-700"
					: "border-zinc-200 text-zinc-600 hover:bg-zinc-50",
			)}>
			{label}
		</button>
	);
}

function Notice({
	tone,
	children,
}: {
	tone: "pause" | "renew" | "cancel";
	children: string;
}) {
	const danger = tone === "cancel";
	return (
		<div
			className={cn(
				"mt-3 flex items-center gap-2 rounded-lg px-3 py-2",
				danger ? "bg-red-50" : "bg-violet-50",
			)}>
			{danger ? (
				<TriangleAlert className="h-3.5 w-3.5 shrink-0 text-red-500" />
			) : tone === "renew" ? (
				<RefreshCw className="h-3.5 w-3.5 shrink-0 text-violet-500" />
			) : (
				<Pause className="h-3.5 w-3.5 shrink-0 text-violet-500" />
			)}
			<p
				className={cn(
					"text-[13px] font-medium",
					danger ? "text-red-700" : "text-violet-700",
				)}>
				{children}
			</p>
		</div>
	);
}

function subscriptionLabel(item: RechargeSubscriptionSummary): string {
	return [item.productTitle, item.variantTitle].filter(Boolean).join(" · ");
}

function subscriptionMeta(item: RechargeSubscriptionSummary): string {
	const status = normalizeStatus(item.status);
	const cadence =
		item.orderIntervalFrequency && item.orderIntervalUnit
			? `every ${item.orderIntervalFrequency} ${item.orderIntervalUnit}${item.orderIntervalFrequency === 1 ? "" : "s"}`
			: null;
	if (status === "active") {
		const next = item.nextChargeAt
			? `next charge ${formatLongDate(item.nextChargeAt)}`
			: null;
		return [cadence, next].filter(Boolean).join(" · ") || "Active";
	}
	if (item.cancelledAt) {
		return `Cancelled ${formatLongDate(item.cancelledAt)}`;
	}
	return cadence ?? formatShopifyStatus(status) ?? status;
}

function statusPillClass(status: string): string {
	if (status === "active") return "bg-emerald-100 text-emerald-800";
	if (status === "cancelled") return "bg-red-100 text-red-800";
	if (status === "expired") return "bg-amber-100 text-amber-900";
	return "bg-zinc-100 text-zinc-600";
}

function normalizeStatus(status: string): string {
	return status.trim().toLowerCase();
}

function pendingLabel(operation: Operation): string {
	if (operation === "pause") return "Pausing…";
	if (operation === "renew") return "Renewing…";
	return "Cancelling…";
}

function confirmLabel(operation: Operation, months: PauseMonths): string {
	if (operation === "pause") {
		return `Pause for ${months} ${months === 1 ? "month" : "months"}`;
	}
	if (operation === "renew") return "Renew subscription";
	return "Cancel subscription";
}

function pauseResumeOn(months: PauseMonths, from: Date = new Date()): string {
	const next = new Date(
		Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, from.getUTCDate()),
	);
	return next.toISOString().slice(0, 10);
}
