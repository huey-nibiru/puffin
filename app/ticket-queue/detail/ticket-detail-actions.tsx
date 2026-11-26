"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmedActionError, type ActionType } from "../_shared/action-types";
import { CheckIcon } from "../_shared/icons";
import {
	confirmTicketAction,
	deferTicket,
	updateReplyDraft,
} from "../actions/select-action";
import { TicketActionSelect } from "./ticket-action-select";

type TicketDetailActionsProps = {
	ticketId: string;
	actionId: string | null;
	replyDraft: string | null;
	selectedActionType: ActionType | null;
	canEdit: boolean;
};

type Mode = "idle" | "editing_reply" | "choosing_action";

export function TicketDetailActions({
	ticketId,
	actionId,
	replyDraft,
	selectedActionType,
	canEdit,
}: TicketDetailActionsProps) {
	const router = useRouter();
	const [mode, setMode] = useState<Mode>("idle");
	const [draft, setDraft] = useState(replyDraft ?? "");
	const [isPending, startTransition] = useTransition();
	const [actionError, setActionError] = useState<string | null>(null);

	function handleHandleYourself() {
		if (!actionId) return;
		setActionError(null);
		startTransition(async () => {
			const result = await confirmTicketAction(ticketId, actionId);
			const message = confirmedActionError(result);
			if (message) {
				setActionError(message);
				return;
			}
			window.dispatchEvent(new Event("puffin:focus-reply"));
			router.refresh();
		});
	}

	function handleSaveReply() {
		if (!actionId) return;
		startTransition(async () => {
			await updateReplyDraft(ticketId, actionId, draft);
			setMode("idle");
		});
	}

	function handleDefer() {
		startTransition(async () => {
			await deferTicket(ticketId);
			router.back();
		});
	}

	// Keyboard shortcuts: A / E / O / S, matching the hints in the mockup.
	// Ignored while typing in an input, textarea, or the contenteditable reply/remark box.
	useEffect(() => {
		if (!canEdit) return;
		function onKeyDown(event: KeyboardEvent) {
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			if (isEditableTarget(event.target)) return;

			switch (event.key.toLowerCase()) {
				case "a":
					handleHandleYourself();
					break;
				case "e":
					setMode("editing_reply");
					break;
				case "o":
					setMode((current) =>
						current === "choosing_action" ? "idle" : "choosing_action",
					);
					break;
				case "s":
					handleDefer();
					break;
				case "escape":
					setMode("idle");
					break;
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [actionId, draft, canEdit]);

	return (
		<div className="sticky bottom-0 border-t border-zinc-200 bg-surface">
			{actionError ? (
				<p className="border-b border-red-100 bg-red-50 px-5 py-2 text-[13px] text-red-700">
					{actionError}
				</p>
			) : null}
			{mode === "editing_reply" && (
				<div className="border-b border-zinc-200 bg-zinc-50 px-5 py-4">
					<textarea
						value={draft}
						onChange={(event) => setDraft(event.target.value)}
						rows={4}
						className="w-full resize-none rounded-lg border border-zinc-200 bg-surface p-3 text-sm text-foreground outline-none focus:border-zinc-400"
						placeholder="Write the reply we'll send…"
					/>
					<div className="mt-2 flex justify-end gap-2">
						<button
							type="button"
							onClick={() => setMode("idle")}
							className="rounded-lg border border-zinc-200 bg-surface px-3 py-1.5 text-[13px] font-medium text-zinc-600 hover:bg-zinc-50">
							Cancel
						</button>
						<button
							type="button"
							disabled={isPending}
							onClick={handleSaveReply}
							className="rounded-lg bg-black px-3 py-1.5 text-[13px] font-medium text-white hover:bg-zinc-800 disabled:opacity-50">
							{isPending ? "Saving…" : "Save reply"}
						</button>
					</div>
				</div>
			)}

			{mode === "choosing_action" && (
				<div className="border-b border-zinc-200 bg-surface px-5 py-3">
					<p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						Choose a different action
					</p>
					<TicketActionSelect
						ticketId={ticketId}
						selectedActionType={selectedActionType}
						onSelected={() => setMode("idle")}
					/>
				</div>
			)}
		</div>
	);
}

function isEditableTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	if (target.isContentEditable) return true;
	return Boolean(
		target.closest(
			"input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='textbox']",
		),
	);
}
