"use client";

import { useTransition } from "react";
import {
	ACTION_TYPE_LABELS,
	ACTION_TYPES,
	type ActionType,
} from "./action-types";
import { selectTicketAction } from "./select-action";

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

	function handleSelect(type: ActionType) {
		startTransition(async () => {
			await selectTicketAction(ticketId, type);
			onSelected?.();
		});
	}

	return (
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
	);
}
