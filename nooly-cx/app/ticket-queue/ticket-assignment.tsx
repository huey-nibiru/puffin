"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignTicket } from "./assign-ticket";
import { formatAssigneeName, formatInitials } from "./format";
import { ChevronDownIcon } from "./icons";
import type { TicketAssignee } from "./queue-types";

type TicketAssignmentProps = {
	ticketId: string;
	assignedTo: TicketAssignee | null;
	currentUserId: string | null;
	currentUserRole: "admin" | "agent" | null;
	assignableUsers: TicketAssignee[];
};

export function TicketAssignment({
	ticketId,
	assignedTo,
	currentUserId,
	currentUserRole,
	assignableUsers,
}: TicketAssignmentProps) {
	const router = useRouter();
	const rootRef = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const [isPending, startTransition] = useTransition();
	const [error, setError] = useState<string | null>(null);
	const assignedToMe = Boolean(
		assignedTo && currentUserId && assignedTo.id === currentUserId,
	);
	const canAssign =
		Boolean(currentUserId) &&
		(!assignedTo || assignedToMe || currentUserRole === "admin");
	const usersForSelect =
		assignedTo && !assignableUsers.some((user) => user.id === assignedTo.id)
			? [assignedTo, ...assignableUsers]
			: assignableUsers;
	const label = assignedTo ? formatAssigneeName(assignedTo) : "Unassigned";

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

	function handleSelect(userId: string | null) {
		if ((userId ?? "") === (assignedTo?.id ?? "")) {
			setOpen(false);
			return;
		}
		setError(null);
		startTransition(async () => {
			const result = await assignTicket(ticketId, userId);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setOpen(false);
			if (userId && currentUserId && userId === currentUserId) {
				router.push(`/main?view=mine&ticket=${ticketId}`);
			}
		});
	}

	const bubbleClass = `inline-flex max-w-[160px] items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2 text-[12px] font-medium transition-colors sm:max-w-[220px] ${
		assignedTo
			? "border-zinc-200 bg-zinc-50 text-zinc-700"
			: "border-[#d7dbff] bg-accent-soft text-accent"
	}`;

	return (
		<div ref={rootRef} className="relative shrink-0">
			{canAssign ? (
				<button
					type="button"
					disabled={isPending}
					aria-haspopup="listbox"
					aria-expanded={open}
					aria-label={
						assignedTo
							? `Assigned to ${label}. Reassign ticket`
							: "Unassigned. Assign ticket"
					}
					title={error ?? undefined}
					onClick={() => setOpen((current) => !current)}
					className={`${bubbleClass} disabled:opacity-50 ${
						assignedTo
							? "hover:border-zinc-300 hover:bg-zinc-100"
							: "hover:brightness-[0.97]"
					}`}>
					<AssigneeAvatar name={assignedTo ? label : null} />
					<span className="truncate">{isPending ? "Assigning…" : label}</span>
					<ChevronDownIcon
						className={`h-3 w-3 shrink-0 text-zinc-400 transition-transform ${
							open ? "rotate-180" : ""
						}`}
					/>
				</button>
			) : (
				<span
					className={bubbleClass}
					title={
						assignedTo
							? "Only the assigned agent or an admin can change this ticket."
							: undefined
					}>
					<AssigneeAvatar name={assignedTo ? label : null} />
					<span className="truncate">{label}</span>
				</span>
			)}

			{open && canAssign && (
				<ul
					role="listbox"
					aria-label="Assign ticket"
					className="absolute left-0 top-full z-20 mt-1 max-h-64 min-w-[200px] overflow-y-auto rounded-lg border border-zinc-200 bg-surface py-1 shadow-lg">
					<li role="option" aria-selected={!assignedTo}>
						<button
							type="button"
							disabled={isPending}
							onClick={() => handleSelect(null)}
							className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] transition-colors hover:bg-zinc-50 disabled:opacity-50 ${
								assignedTo ? "text-zinc-700" : "font-semibold text-foreground"
							}`}>
							<AssigneeAvatar name={null} />
							<span className="min-w-0 flex-1 truncate">Unassigned</span>
							{!assignedTo && <span className="text-zinc-400">✓</span>}
						</button>
					</li>
					{usersForSelect.map((user) => {
						const selected = assignedTo?.id === user.id;
						const name = formatAssigneeName(user);
						return (
							<li key={user.id} role="option" aria-selected={selected}>
								<button
									type="button"
									disabled={isPending}
									onClick={() => handleSelect(user.id)}
									className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] transition-colors hover:bg-zinc-50 disabled:opacity-50 ${
										selected ? "font-semibold text-foreground" : "text-zinc-700"
									}`}>
									<AssigneeAvatar name={name} />
									<span className="min-w-0 flex-1 truncate">
										{name}
										{currentUserId && user.id === currentUserId ? " (you)" : ""}
									</span>
									{selected && <span className="text-zinc-400">✓</span>}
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

function AssigneeAvatar({ name }: { name: string | null }) {
	return (
		<span
			className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold ${
				name ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-400"
			}`}>
			{name ? formatInitials(name) : "?"}
		</span>
	);
}
