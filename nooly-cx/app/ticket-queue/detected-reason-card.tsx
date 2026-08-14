"use client";

import { useTransition } from "react";
import { CheckIcon, SparkleIcon } from "./icons";
import { confirmTicketAction } from "./select-action";

type DetectedReasonCardProps = {
	ticketId: string;
	actionId: string | null;
	summary: string;
	detail: string;
	onChangeClick: () => void;
};

export function DetectedReasonCard({
	ticketId,
	actionId,
	summary,
	detail,
	onChangeClick,
}: DetectedReasonCardProps) {
	const [isPending, startTransition] = useTransition();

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
					<p className="text-[13px] font-semibold text-black">Detected reason</p>
				</div>
				<p className="mt-1 text-sm text-zinc-700">
					{summary} <span className="text-zinc-400">·</span> {detail}
				</p>
			</div>

			<div className="flex shrink-0 items-center gap-2">
				<span className="hidden text-[11px] text-zinc-400 sm:inline">Only visible to you</span>
				<button
					type="button"
					onClick={onChangeClick}
					className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-[13px] font-medium text-black transition-colors hover:bg-zinc-50">
					Change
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
		</div>
	);
}
