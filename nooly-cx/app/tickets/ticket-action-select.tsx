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
};

export function TicketActionSelect({
	ticketId,
	selectedActionType,
}: TicketActionSelectProps) {
	const [isPending, startTransition] = useTransition();

	function handleChange(event: React.ChangeEvent<HTMLSelectElement>) {
		const value = event.target.value;
		if (!value) return;

		startTransition(async () => {
			await selectTicketAction(ticketId, value as ActionType);
		});
	}

	return (
		<select
			value={selectedActionType ?? ""}
			onChange={handleChange}
			disabled={isPending}
			className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-black outline-none transition-colors focus:border-zinc-400 disabled:opacity-60">
			<option value="" disabled>
				Select action…
			</option>
			{ACTION_TYPES.map((type) => (
				<option key={type} value={type}>
					{ACTION_TYPE_LABELS[type]}
				</option>
			))}
		</select>
	);
}
