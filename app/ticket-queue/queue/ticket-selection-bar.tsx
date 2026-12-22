"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
	bulkAssignTickets,
	bulkSetTicketStatus,
} from "../actions/bulk-ticket-actions";
import {
	executeBatchResolution,
	previewBatchResolution,
	type BatchPreview,
	type BatchResolutionKind,
} from "../actions/batch-resolution-actions";
import { MAX_RESOLUTION_BATCH } from "@/lib/tickets/batch-resolution";
import { formatAssigneeName } from "../_shared/format";
import { ChevronDownIcon } from "../_shared/icons";
import type { TicketAssignee, TicketView } from "../_shared/queue-types";
import { queueStatusLabel, stayOnCurrentQueue } from "../detail/ticket-status-menu";
import { notifyThreadsFiled, statusLeavesQueue } from "../open-mail/filed-threads";
import type { MailListLocation } from "../open-mail/open-mail-params";

const STATUS_OPTIONS: TicketView[] = ["open", "snoozed", "closed", "spam", "trash"];

const BAR_CLASS =
	"relative inline-flex items-center gap-2 rounded-full bg-brand-background p-2 shadow-brand-500 before:pointer-events-none before:absolute before:inset-0 before:z-10 before:rounded-full before:mix-blend-luminosity before:shadow-brand-bevel-100 before:content-[''] dark:border dark:border-brand-border dark:shadow-none dark:before:hidden";

export function TicketSelectionBar({
	selectedCount,
	ticketIds,
	openableThreadIds,
	selectedThreadIds,
	location,
	assignableUsers,
	currentUserId,
	allSelected,
	selectingAll,
	onSelectAll,
	onClear,
	onKeepTicketIds,
}: {
	selectedCount: number;
	ticketIds: string[];
	openableThreadIds: string[];
	selectedThreadIds: string[];
	location: MailListLocation;
	assignableUsers: TicketAssignee[];
	currentUserId: string | null;
	allSelected: boolean;
	selectingAll: boolean;
	onSelectAll: () => void;
	onClear: () => void;
	onKeepTicketIds?: (ticketIds: string[]) => void;
}) {
	const router = useRouter();
	const rootRef = useRef<HTMLDivElement>(null);
	const [menu, setMenu] = useState<"assign" | "status" | null>(null);
	const [batchKind, setBatchKind] = useState<BatchResolutionKind | null>(null);
	const [preview, setPreview] = useState<BatchPreview | null>(null);
	const [overrideLimits, setOverrideLimits] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();
	const hasTickets = ticketIds.length > 0;
	const hasOpenable = openableThreadIds.length > 0;
	const canSetStatus = hasTickets || hasOpenable;

	useEffect(() => {
		if (!menu) return;
		function onPointerDown(event: PointerEvent) {
			if (!rootRef.current?.contains(event.target as Node)) setMenu(null);
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") setMenu(null);
		}
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [menu]);

	useEffect(() => {
		if (menu === "assign" && !hasTickets) setMenu(null);
		if (menu === "status" && !canSetStatus) setMenu(null);
	}, [menu, hasTickets, canSetStatus]);

	function finish(
		result: { ok: boolean; updated: number; failed: number; error: string | null },
		fallbackError = "Those tickets could not be changed.",
		leaveConversation = false,
	) {
		setMenu(null);
		if (result.failed === 0 && result.ok) {
			setError(null);
			onClear();
			if (leaveConversation) stayOnCurrentQueue(router);
			else router.refresh();
			return;
		}
		if (result.updated > 0) router.refresh();
		setError(
			result.updated > 0
				? `Updated ${result.updated}. ${result.failed} could not be changed.`
				: (result.error ?? fallbackError),
		);
	}

	function assign(userId: string | null) {
		if (isPending || !hasTickets) return;
		setError(null);
		startTransition(async () => {
			finish(await bulkAssignTickets(ticketIds, userId));
		});
	}

	function openBatch(kind: BatchResolutionKind) {
		if (isPending || !hasTickets) return;
		setMenu(null);
		setError(null);
		startTransition(async () => {
			const next = await previewBatchResolution(ticketIds, kind);
			setPreview(next);
			setBatchKind(kind);
		});
	}

	function confirmBatch() {
		if (!batchKind || isPending) return;
		startTransition(async () => {
			const result = await executeBatchResolution(
				ticketIds,
				batchKind,
				overrideLimits,
			);
			setBatchKind(null);
			setPreview(null);
			if (result.updated > 0) router.refresh();
			if (result.failedTicketIds.length > 0) {
				onKeepTicketIds?.(result.failedTicketIds);
				setError(
					result.results
						.filter((row) => !row.ok)
						.map((row) => row.message)
						.slice(0, 3)
						.join(" "),
				);
				return;
			}
			onClear();
		});
	}

	function changeStatus(status: TicketView) {
		if (isPending || !canSetStatus) return;
		const threadIds = selectedThreadIds;
		const leave = statusLeavesQueue(location, status);
		setError(null);
		startTransition(async () => {
			const result = await bulkSetTicketStatus(ticketIds, status, openableThreadIds);
			setMenu(null);
			const filed =
				result.failed === 0 ? threadIds : (result.movedThreadIds ?? []);
			if (result.updated > 0 && leave && filed.length > 0) {
				notifyThreadsFiled(status, filed);
			}
			if (result.failed === 0 && result.ok) {
				setError(null);
				onClear();
				if (leave) stayOnCurrentQueue(router, threadIds);
				else router.refresh();
				return;
			}
			if (result.updated > 0) router.refresh();
			setError(
				result.updated > 0
					? `Updated ${result.updated}. ${result.failed} could not be changed.`
					: (result.error ?? "Those tickets could not be changed."),
			);
		});
	}

	return (
		<div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
			<div ref={rootRef} className="pointer-events-auto flex flex-col items-center gap-2">
				{error && (
					<p className="max-w-sm rounded-full bg-surface px-3 py-1 text-center text-[12px] text-red-600 shadow-brand-500">
						{error}
					</p>
				)}
				{preview && batchKind ? (
					<div className="w-[min(92vw,420px)] rounded-2xl border border-zinc-200 bg-surface p-4 shadow-lg">
						<p className="text-sm font-semibold text-foreground">
							Confirm {batchKind === "issue_refund" ? "refunds" : "replacements"}
						</p>
						<p className="mt-1 text-[12px] text-zinc-500">
							Up to {MAX_RESOLUTION_BATCH} tickets. Each ticket uses its stored
							unit selection.
						</p>
						<ul className="mt-3 max-h-56 space-y-2 overflow-y-auto">
							{preview.rows.map((row) => (
								<li
									key={row.ticketId}
									className="rounded-lg border border-zinc-200 px-3 py-2 text-[12px]">
									<p className="font-medium text-foreground">
										{row.ticketNumber} · {row.customer}
									</p>
									<p className="text-zinc-500">
										{row.order ?? "No order"} · {row.units}
										{row.amountLabel ? ` · ${row.amountLabel}` : ""}
									</p>
									{row.skipReason ? (
										<p className="text-red-600">{row.skipReason}</p>
									) : null}
									{row.guardrailNote ? (
										<p className="text-red-600">{row.guardrailNote}</p>
									) : null}
								</li>
							))}
						</ul>
						{batchKind === "issue_refund" ? (
							<p className="mt-2 text-[12px] font-medium text-foreground">
								Total ${preview.totalAmount.toFixed(2)}
							</p>
						) : null}
						<label className="mt-2 flex items-center gap-2 text-[12px] text-zinc-600">
							<input
								type="checkbox"
								checked={overrideLimits}
								onChange={(event) => setOverrideLimits(event.target.checked)}
							/>
							Override cooldown, prior refund, or repeat-replacement limits
						</label>
						<div className="mt-3 flex justify-end gap-2">
							<button
								type="button"
								className="rounded-md px-3 py-1.5 text-[13px] text-zinc-600"
								onClick={() => {
									setPreview(null);
									setBatchKind(null);
								}}>
								Cancel
							</button>
							<button
								type="button"
								disabled={
									isPending ||
									preview.rows.every(
										(row) =>
											Boolean(row.skipReason) ||
											(Boolean(row.guardrailNote) && !overrideLimits),
									)
								}
								className="rounded-md bg-zinc-900 px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-60"
								onClick={confirmBatch}>
								Confirm
							</button>
						</div>
					</div>
				) : null}
				<div className={BAR_CLASS}>
					<p className="relative z-20 px-2 text-[13px] font-medium text-foreground">
						{selectedCount} selected
					</p>
					<button
						type="button"
						disabled={isPending || selectingAll}
						onClick={() => {
							setMenu(null);
							if (allSelected) onClear();
							else onSelectAll();
						}}
						className="relative z-20 inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-medium text-foreground hover:bg-zinc-100 disabled:opacity-60">
						{selectingAll ? "Selecting…" : allSelected ? "Deselect all" : "Select all"}
					</button>
					<div className="relative z-20">
						<button
							type="button"
							aria-haspopup="listbox"
							aria-expanded={menu === "assign"}
							disabled={isPending || !hasTickets}
							title={hasTickets ? undefined : "Only detected tickets can be assigned"}
							onClick={() => setMenu((current) => (current === "assign" ? null : "assign"))}
							className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium text-foreground hover:bg-zinc-100 disabled:opacity-60">
							Assign
							<ChevronDownIcon className="h-3 w-3 opacity-60" />
						</button>
						{menu === "assign" && (
							<div
								role="listbox"
								aria-label="Assign tickets"
								className="absolute bottom-full left-0 z-30 mb-2 max-h-64 w-[220px] overflow-y-auto rounded-xl border border-zinc-200 bg-surface py-1.5 shadow-lg">
								<button
									type="button"
									role="option"
									disabled={isPending}
									onClick={() => assign(null)}
									className="block w-full px-3 py-2 text-left text-[13px] text-foreground hover:bg-zinc-100">
									Unassigned
								</button>
								{assignableUsers.map((user) => {
									const name = formatAssigneeName(user);
									return (
										<button
											key={user.id}
											type="button"
											role="option"
											disabled={isPending}
											onClick={() => assign(user.id)}
											className="block w-full truncate px-3 py-2 text-left text-[13px] text-foreground hover:bg-zinc-100">
											{name}
											{currentUserId === user.id ? " (you)" : ""}
										</button>
									);
								})}
							</div>
						)}
					</div>
					<button
						type="button"
						disabled={isPending || !hasTickets}
						onClick={() => openBatch("issue_refund")}
						className="relative z-20 inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-medium text-foreground hover:bg-zinc-100 disabled:opacity-60">
						Refund
					</button>
					<button
						type="button"
						disabled={isPending || !hasTickets}
						onClick={() => openBatch("issue_replacement")}
						className="relative z-20 inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-medium text-foreground hover:bg-zinc-100 disabled:opacity-60">
						Replace
					</button>
					<div className="relative z-20">
						<button
							type="button"
							aria-haspopup="listbox"
							aria-expanded={menu === "status"}
							disabled={isPending || !canSetStatus}
							onClick={() => setMenu((current) => (current === "status" ? null : "status"))}
							className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium text-foreground hover:bg-zinc-100 disabled:opacity-60">
							Status
							<ChevronDownIcon className="h-3 w-3 opacity-60" />
						</button>
						{menu === "status" && (
							<div
								role="listbox"
								aria-label="Change ticket status"
								className="absolute bottom-full right-0 z-30 mb-2 w-[160px] overflow-hidden rounded-xl border border-zinc-200 bg-surface py-1.5 shadow-lg">
								{STATUS_OPTIONS.map((status) => (
									<button
										key={status}
										type="button"
										role="option"
										disabled={isPending}
										onClick={() => changeStatus(status)}
										className="block w-full px-3 py-2 text-left text-[13px] text-foreground hover:bg-zinc-100">
										{queueStatusLabel(status)}
									</button>
								))}
							</div>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}
