"use client";

import { useState, useTransition } from "react";
import {
	ACTION_TYPE_LABELS,
	ACTION_TYPES,
	type ActionType,
} from "../_shared/action-types";
import { selectTicketAction } from "../actions/select-action";

type TicketActionSelectProps = {
	ticketId: string;
	selectedActionType: ActionType | null;
	onSelected?: () => void;
};

export function TicketActionSelect({
	ticketId,
	selectedActionType,
	onSelected,
}: TicketActionSelectProps) {
	const [isPending, startTransition] = useTransition();
	const [error, setError] = useState<string | null>(null);

	function handleSelect(type: ActionType) {
		setError(null);
		startTransition(async () => {
			try {
				await selectTicketAction(ticketId, type);
				onSelected?.();
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Couldn't change this action.",
				);
			}
		});
	}

	return (
		<div>
			<ul className="w-full py-1">
				{ACTION_TYPES.map((type) => (
					<li key={type}>
						<button
							type="button"
							disabled={isPending}
							onClick={() => handleSelect(type)}
							className={`flex w-full items-center justify-between px-3 py-2 text-left text-[13px] transition-colors hover:bg-zinc-50 disabled:opacity-50 ${
								type === selectedActionType
									? "font-semibold text-foreground"
									: "text-zinc-700"
							}`}>
							{ACTION_TYPE_LABELS[type]}
							{type === selectedActionType && (
								<span className="text-zinc-400">✓</span>
							)}
						</button>
					</li>
				))}
			</ul>
			{error && (
				<p className="px-3 pb-2 text-[12px] text-red-600">{error}</p>
			)}
		</div>
	);
}
