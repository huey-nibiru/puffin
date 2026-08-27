"use client";

import { useEffect, useState, useTransition } from "react";
import {
	ACTION_TYPE_LABELS,
	TICKET_CATEGORY_LABELS,
	type ActionType,
} from "./action-types";
import { formatCurrency } from "./format";
import { CheckIcon, SparkleIcon } from "./icons";
import { confirmTicketAction, updateRefundAmount } from "./select-action";
import { TicketActionSelect } from "./ticket-action-select";

type DetectedReasonCardProps = {
	ticketId: string;
	actionId: string | null;
	selectedActionType: ActionType | null;
	category: string | null;
	refundAmount: number | null;
	orderTotal: number | null;
};

const AMOUNT_PATTERN = /^\d*\.?\d{0,2}$/;

function amountTextFrom(refundAmount: number | null, orderTotal: number | null): string {
	const value = refundAmount ?? orderTotal;
	if (value == null) return "";
	return value.toFixed(2);
}

function parseAmountText(raw: string): number | null {
	const cleaned = raw.trim();
	if (cleaned === "" || cleaned === ".") return null;
	const next = Number(cleaned);
	if (!Number.isFinite(next)) return null;
	return Math.max(0, Math.round(next * 100) / 100);
}

export function DetectedReasonCard({
	ticketId,
	actionId,
	selectedActionType,
	category,
	refundAmount,
	orderTotal,
}: DetectedReasonCardProps) {
	const [isPending, startTransition] = useTransition();
	const [isChoosingAction, setIsChoosingAction] = useState(false);
	const [amountText, setAmountText] = useState(amountTextFrom(refundAmount, orderTotal));

	useEffect(() => {
		setAmountText(amountTextFrom(refundAmount, orderTotal));
	}, [ticketId, actionId, refundAmount, orderTotal]);

	function persistAmount(next: number) {
		if (!actionId) return;
		startTransition(async () => {
			await updateRefundAmount(ticketId, actionId, next);
		});
	}

	function commitAmount() {
		const parsed = parseAmountText(amountText);
		if (parsed == null) {
			setAmountText(amountTextFrom(refundAmount, orderTotal));
			return;
		}
		setAmountText(parsed.toFixed(2));
		persistAmount(parsed);
	}

	function handleConfirm() {
		if (!actionId) return;
		startTransition(async () => {
			if (selectedActionType === "issue_refund") {
				const parsed = parseAmountText(amountText);
				if (parsed != null) {
					await updateRefundAmount(ticketId, actionId, parsed);
				}
			}
			await confirmTicketAction(ticketId, actionId);
		});
	}

	return (
		<div className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3">
			<div className="flex items-center gap-2">
				<SparkleIcon className="h-3.5 w-3.5 text-violet-500" />
				<p className="text-[13px] font-semibold text-black">
					Detected reason · Action
				</p>
			</div>
			<p className="mt-1 text-sm text-zinc-700">
				{detectedReasonLabel(selectedActionType, category)}
			</p>
			<p className="mt-1 text-[11px] text-zinc-400">Only visible to you</p>

			{selectedActionType === "issue_refund" && (
				<div className="mt-3">
					<div className="flex items-center justify-between gap-2">
						<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							Refund amount
						</p>
						<label className="flex items-center gap-1">
							<span className="text-[13px] font-semibold text-black">$</span>
							<input
								type="text"
								inputMode="decimal"
								value={amountText}
								disabled={!actionId}
								placeholder="0.00"
								onChange={(event) => {
									const next = event.target.value;
									if (next === "" || AMOUNT_PATTERN.test(next)) {
										setAmountText(next);
									}
								}}
								onBlur={commitAmount}
								onKeyDown={(event) => {
									if (event.key === "Enter") {
										event.currentTarget.blur();
									}
								}}
								className="w-20 rounded-md border border-zinc-200 bg-white px-2 py-1 text-right text-[13px] font-semibold tabular-nums text-black outline-none focus:border-zinc-400"
								aria-label="Refund amount in dollars"
							/>
						</label>
					</div>
					{orderTotal != null && (
						<p className="mt-1 text-[11px] text-zinc-400">
							Order total {formatCurrency(orderTotal)}
						</p>
					)}
				</div>
			)}

			<div className="mt-3 flex items-center gap-2">
				<button
					type="button"
					onClick={() => setIsChoosingAction((open) => !open)}
					className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-[13px] font-medium text-black transition-colors hover:bg-zinc-50">
					{isChoosingAction ? "Close" : "Change"}
				</button>
				<button
					type="button"
					onClick={handleConfirm}
					disabled={isPending || !actionId}
					className="flex items-center gap-1.5 rounded-lg bg-black px-3 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50">
					<CheckIcon className="h-3.5 w-3.5" />
					{isPending ? "Confirming…" : "Confirm"}
				</button>
			</div>
			{isChoosingAction && (
				<div className="mt-2 overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-sm">
					<TicketActionSelect
						ticketId={ticketId}
						selectedActionType={selectedActionType}
						onSelected={() => setIsChoosingAction(false)}
					/>
				</div>
			)}
		</div>
	);
}

function detectedReasonLabel(
	actionType: ActionType | null,
	category: string | null,
): string {
	const action = actionType ? ACTION_TYPE_LABELS[actionType] : null;
	const categoryLabel = category
		? (TICKET_CATEGORY_LABELS[category] ?? category)
		: null;
	if (action && categoryLabel) return `${categoryLabel} · ${action}`;
	return action ?? categoryLabel ?? "Needs triage";
}
