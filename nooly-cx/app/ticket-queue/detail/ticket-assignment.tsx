"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { assignTicket } from "../actions/assign-ticket";
import { cn } from "../_shared/cn";
import { formatAssigneeName, formatInitials } from "../_shared/format";
import { ChevronDownIcon } from "../_shared/icons";
import type { TicketAssignee } from "../_shared/queue-types";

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
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();
	const label = assignedTo ? formatAssigneeName(assignedTo) : "Unassigned";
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

	function handleReassign(userId: string | null) {
		if (!canAssign || isPending) return;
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
				return;
			}
			router.refresh();
		});
	}

	return (
		<div ref={rootRef} className="relative shrink-0">
			<button
				type="button"
				aria-haspopup="listbox"
				aria-expanded={open}
				aria-label={`Assignment: ${label}`}
				disabled={!canAssign || isPending}
				title={
					canAssign
						? label
						: "Only the assigned agent or an admin can reassign this ticket."
				}
				onClick={() => setOpen((current) => !current)}
				className={cn(
					"inline-flex max-w-[160px] items-center gap-1.5 rounded-[5px] border py-0.5 pl-0.5 pr-1.5 text-[12px] font-medium sm:max-w-[220px]",
					assignedTo
						? "border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100"
						: "border-[#d7dbff] bg-accent-soft text-accent hover:border-accent/40",
					"disabled:cursor-not-allowed disabled:opacity-60",
				)}>
				<AssigneeAvatar name={assignedTo ? label : null} />
				<span className="min-w-0 truncate">{label}</span>
				<ChevronDownIcon className="h-3 w-3 shrink-0 opacity-60" />
			</button>
			{open && (
				<div
					role="listbox"
					aria-label="Assign ticket"
					className="absolute right-0 top-full z-30 mt-1 w-[240px] overflow-hidden rounded-[12px] border border-zinc-200 bg-surface py-1.5 shadow-lg">
					<ul className="max-h-64 overflow-y-auto px-1.5">
						<li>
							<Choice
								selected={!assignedTo}
								disabled={isPending}
								onClick={() => handleReassign(null)}>
								<AssigneeAvatar name={null} />
								<span className="min-w-0 flex-1 truncate">Unassigned</span>
							</Choice>
						</li>
						{usersForSelect.map((user) => {
							const selected = assignedTo?.id === user.id;
							const name = formatAssigneeName(user);
							return (
								<li key={user.id}>
									<Choice
										selected={selected}
										disabled={isPending}
										onClick={() => handleReassign(user.id)}>
										<AssigneeAvatar name={name} />
										<span className="min-w-0 flex-1 truncate">
											{name}
											{currentUserId && user.id === currentUserId
												? " (you)"
												: ""}
										</span>
									</Choice>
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

export function AssigneeAvatar({ name }: { name: string | null }) {
	return (
		<span
			className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold ${
				name ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-400"
			}`}>
			{name ? formatInitials(name) : "?"}
		</span>
	);
}

function Choice({
	selected,
	disabled,
	onClick,
	children,
}: {
	selected: boolean;
	disabled?: boolean;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			role="option"
			aria-selected={selected}
			disabled={disabled}
			onClick={onClick}
			className={cn(
				"flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-[13px] transition-colors hover:bg-zinc-100 disabled:opacity-50",
				selected ? "font-semibold text-foreground" : "text-zinc-700",
			)}>
			{children}
			{selected && <span className="text-zinc-400">✓</span>}
		</button>
	);
}
