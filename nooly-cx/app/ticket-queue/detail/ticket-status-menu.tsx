"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { canChangeTicketStatus } from "../_shared/can-edit-ticket";
import { cn } from "../_shared/cn";
import { ChevronDownIcon } from "../_shared/icons";
import type { TicketAssignee, TicketView } from "../_shared/queue-types";
import { setTicketStatus } from "../actions/update-ticket-status";

const STATUS_OPTIONS: TicketView[] = [
	"open",
	"snoozed",
	"closed",
	"spam",
	"trash",
];

type TicketStatusMenuProps = {
	ticketId: string;
	status: TicketView;
	assignedTo: TicketAssignee | null;
	currentUserId: string | null;
	currentUserRole: "admin" | "agent" | null;
};

export function TicketStatusMenu({
	ticketId,
	status,
	assignedTo,
	currentUserId,
	currentUserRole,
}: TicketStatusMenuProps) {
	const canChangeStatus = canChangeTicketStatus({
		assignedToId: assignedTo?.id,
		userId: currentUserId,
		role: currentUserRole,
	});
	const router = useRouter();
	const rootRef = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();
	const label = queueStatusLabel(status);

	useEffect(() => {
		setOpen(false);
		setError(null);
	}, [ticketId]);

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

	function handleStatus(next: TicketView) {
		if (!canChangeStatus || isPending) return;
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
			router.push(`/main?view=${next}&ticket=${ticketId}`);
		});
	}

	return (
		<div ref={rootRef} className="relative shrink-0">
			<button
				type="button"
				aria-haspopup="listbox"
				aria-expanded={open}
				aria-label={`Status: ${label}`}
				disabled={!canChangeStatus || isPending}
				title={
					canChangeStatus
						? label
						: "Only the assigned agent or an admin can change this ticket."
				}
				onClick={() => setOpen((current) => !current)}
				className="inline-flex items-center gap-1 rounded-[5px] border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[12px] font-medium text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60">
				{label}
				<ChevronDownIcon className="h-3 w-3 shrink-0 opacity-60" />
			</button>
			{open && (
				<div
					role="listbox"
					aria-label="Ticket status"
					className="absolute right-0 top-full z-30 mt-1 w-[180px] overflow-hidden rounded-[12px] border border-zinc-200 bg-surface py-1.5 shadow-lg">
					<ul className="px-1.5">
						{STATUS_OPTIONS.map((value) => {
							const selected = value === status;
							return (
								<li key={value}>
									<button
										type="button"
										role="option"
										aria-selected={selected}
										disabled={isPending}
										onClick={() => handleStatus(value)}
										className={cn(
											"flex w-full items-center justify-between rounded-[10px] px-2.5 py-2 text-left text-[13px] transition-colors hover:bg-zinc-100 disabled:opacity-50",
											selected
												? "font-semibold text-foreground"
												: "text-zinc-700",
										)}>
										{queueStatusLabel(value)}
										{selected && <span className="text-zinc-400">✓</span>}
									</button>
								</li>
							);
						})}
					</ul>
					{error && (
						<p className="px-4 py-2 text-[12px] text-red-500">{error}</p>
					)}
				</div>
			)}
		</div>
	);
}

export function queueStatusLabel(status: TicketView): string {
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
