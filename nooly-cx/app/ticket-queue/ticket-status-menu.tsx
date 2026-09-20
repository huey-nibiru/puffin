"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDownIcon } from "./icons";
import type { TicketView } from "./queue-types";
import {
	setTicketStatus,
	type TicketStatusAction,
} from "./update-ticket-status";

const STATUS_OPTIONS: Array<{
	status: TicketStatusAction;
	label: string;
	description: string;
}> = [
	{
		status: "open",
		label: "Open",
		description: "Put it back in the working queue.",
	},
	{
		status: "snoozed",
		label: "Snooze",
		description: "Park this until it should come back.",
	},
	{
		status: "spam",
		label: "Spam",
		description: "Remove it from the working queue.",
	},
	{
		status: "trash",
		label: "Trash",
		description: "Delete it from normal views.",
	},
	{
		status: "closed",
		label: "Close",
		description: "Mark this ticket resolved.",
	},
];

type TicketStatusMenuProps = {
	ticketId: string;
	status: TicketView;
	canEdit: boolean;
};

export function TicketStatusMenu({
	ticketId,
	status,
	canEdit,
}: TicketStatusMenuProps) {
	const router = useRouter();
	const rootRef = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const [isPending, startTransition] = useTransition();
	const [error, setError] = useState<string | null>(null);
	const label = queueStatusLabel(status);

	useEffect(() => {
		if (!open) return;
		function onPointerDown(event: PointerEvent) {
			if (!rootRef.current?.contains(event.target as Node)) {
				setOpen(false);
			}
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") setOpen(false);
		}
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	function handleSelect(next: TicketStatusAction) {
		if (next === status) {
			setOpen(false);
			return;
		}
		setError(null);
		startTransition(async () => {
			const result = await setTicketStatus(ticketId, next);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setOpen(false);
			const view = next === "open" ? "mine" : next;
			router.push(`/main?view=${view}&ticket=${ticketId}`);
		});
	}

	const bubbleClass =
		"inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 py-0.5 pl-2.5 pr-2 text-[12px] font-medium text-zinc-700 transition-colors";

	return (
		<div ref={rootRef} className="relative shrink-0">
			{canEdit ? (
				<button
					type="button"
					disabled={isPending}
					aria-haspopup="menu"
					aria-expanded={open}
					aria-label={`Ticket is ${label}. Move ticket`}
					title={error ?? "Open, snooze, mark as spam, close, or trash"}
					onClick={() => setOpen((current) => !current)}
					className={`${bubbleClass} hover:border-zinc-300 hover:bg-zinc-100 disabled:opacity-50`}>
					<span>{isPending ? "Updating…" : label}</span>
					<ChevronDownIcon
						className={`h-3 w-3 shrink-0 text-zinc-400 transition-transform ${
							open ? "rotate-180" : ""
						}`}
					/>
				</button>
			) : (
				<span className={bubbleClass} title="Assign this ticket before moving it.">
					{label}
				</span>
			)}

			{open && canEdit && (
				<ul
					role="menu"
					aria-label="Move ticket"
					className="absolute right-0 top-full z-20 mt-1 min-w-[220px] overflow-hidden rounded-lg border border-zinc-200 bg-surface py-1 shadow-lg">
					{STATUS_OPTIONS.map((option) => {
						const selected = status === option.status;
						return (
							<li key={option.status} role="none">
								<button
									type="button"
									role="menuitem"
									disabled={isPending}
									onClick={() => handleSelect(option.status)}
									className={`flex w-full flex-col px-3 py-2 text-left transition-colors hover:bg-zinc-50 disabled:opacity-50 ${
										selected
											? "font-semibold text-foreground"
											: "text-zinc-700"
									}`}>
									<span className="flex items-center justify-between gap-3 text-[13px]">
										{option.label}
										{selected && (
											<span className="text-zinc-400">✓</span>
										)}
									</span>
									<span className="text-[12px] font-normal text-zinc-400">
										{option.description}
									</span>
								</button>
							</li>
						);
					})}
					{error && (
						<li className="border-t border-zinc-100 px-3 py-2 text-[12px] text-red-500">
							{error}
						</li>
					)}
				</ul>
			)}
		</div>
	);
}

function queueStatusLabel(status: TicketView): string {
	switch (status) {
		case "snoozed":
			return "Snoozed";
		case "spam":
			return "Spam";
		case "closed":
			return "Closed";
		case "trash":
			return "Trash";
		default:
			return "Open";
	}
}
