"use client";

import { useEffect, useState, useTransition } from "react";
import {
	ACTION_TYPE_LABELS,
	TICKET_CATEGORY_LABELS,
	type ActionType,
} from "./action-types";
import { CheckIcon, SparkleIcon } from "./icons";
import { confirmTicketAction, updateRefundPercent } from "./select-action";
import { TicketActionSelect } from "./ticket-action-select";

type DetectedReasonCardProps = {
	ticketId: string;
	actionId: string | null;
	selectedActionType: ActionType | null;
	category: string | null;
	refundPercent: number | null;
};

export function DetectedReasonCard({
	ticketId,
	actionId,
	selectedActionType,
	category,
	refundPercent,
}: DetectedReasonCardProps) {
	const [isPending, startTransition] = useTransition();
	const [isChoosingAction, setIsChoosingAction] = useState(false);
	const [percent, setPercent] = useState(refundPercent ?? 100);

	useEffect(() => {
		setPercent(refundPercent ?? 100);
	}, [ticketId, actionId, refundPercent]);

	function persistPercent(next: number) {
		if (!actionId) return;
		startTransition(async () => {
			await updateRefundPercent(ticketId, actionId, next);
		});
	}

	function handleConfirm() {
		if (!actionId) return;
		startTransition(async () => {
			if (selectedActionType === "issue_refund") {
				await updateRefundPercent(ticketId, actionId, percent);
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
							Refund value
						</p>
						<label className="flex items-center gap-1">
							<input
								type="number"
								min={0}
								max={100}
								step={1}
								value={percent}
								disabled={!actionId}
								onChange={(event) => {
									const next = Number(event.target.value);
									if (!Number.isFinite(next)) return;
									setPercent(Math.min(100, Math.max(0, Math.round(next))));
								}}
								onBlur={(event) => {
									const next = Math.min(
										100,
										Math.max(0, Math.round(Number(event.target.value) || 0)),
									);
									setPercent(next);
									persistPercent(next);
								}}
								onKeyDown={(event) => {
									if (event.key === "Enter") {
										event.currentTarget.blur();
									}
								}}
								className="w-14 rounded-md border border-zinc-200 bg-white px-2 py-1 text-right text-[13px] font-semibold tabular-nums text-black outline-none focus:border-zinc-400"
								aria-label="Refund percentage"
							/>
							<span className="text-[13px] font-semibold text-black">%</span>
						</label>
					</div>
					<input
						type="range"
						min={0}
						max={100}
						step={1}
						value={percent}
						disabled={!actionId}
						onChange={(event) => setPercent(Number(event.target.value))}
						onPointerUp={(event) =>
							persistPercent(Number((event.target as HTMLInputElement).value))
						}
						onKeyUp={(event) =>
							persistPercent(Number((event.target as HTMLInputElement).value))
						}
						className="mt-2 w-full accent-black"
						aria-label="Refund percentage slider"
					/>
					<div className="mt-0.5 flex justify-between text-[11px] text-zinc-400">
						<span>0%</span>
						<span>100%</span>
					</div>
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
