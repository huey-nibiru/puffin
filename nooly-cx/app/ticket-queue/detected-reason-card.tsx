"use client";

import { useState, useTransition } from "react";
import {
	ACTION_TYPE_LABELS,
	TICKET_CATEGORY_LABELS,
	type ActionType,
} from "./action-types";
import { CheckIcon, SparkleIcon } from "./icons";
import { confirmTicketAction } from "./select-action";
import { TicketActionSelect } from "./ticket-action-select";

type DetectedReasonCardProps = {
	ticketId: string;
	actionId: string | null;
	selectedActionType: ActionType | null;
	category: string | null;
};

export function DetectedReasonCard({
	ticketId,
	actionId,
	selectedActionType,
	category,
}: DetectedReasonCardProps) {
	const [isPending, startTransition] = useTransition();
	const [isChoosingAction, setIsChoosingAction] = useState(false);

	function handleConfirm() {
		if (!actionId) return;
		startTransition(async () => {
			await confirmTicketAction(ticketId, actionId);
		});
	}

	return (
		<div className="flex items-start justify-between gap-4 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3">
			<div>
				<div className="flex items-center gap-2">
					<SparkleIcon className="h-3.5 w-3.5 text-violet-500" />
					<p className="text-[13px] font-semibold text-black">
						Detected reason · Action
					</p>
				</div>
				<p className="mt-1 text-sm text-zinc-700">
					{detectedReasonLabel(selectedActionType, category)}
				</p>
			</div>

			<div className="flex shrink-0 flex-col items-end">
				<div className="flex items-center gap-2">
					<span className="hidden text-[11px] text-zinc-400 sm:inline">
						Only visible to you
					</span>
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
