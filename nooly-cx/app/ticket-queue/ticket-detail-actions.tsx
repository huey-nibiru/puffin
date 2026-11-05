"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ActionType } from "./action-types";
import { CheckIcon } from "./icons";
import { confirmTicketAction, deferTicket, updateReplyDraft } from "./select-action";
import { TicketActionSelect } from "./ticket-action-select";
import { OPEN_ACTION_PICKER_EVENT } from "./detected-reason-card-client";

type TicketDetailActionsProps = {
	ticketId: string;
	actionId: string | null;
	replyDraft: string | null;
	selectedActionType: ActionType | null;
};

type Mode = "idle" | "editing_reply" | "choosing_action";

export function TicketDetailActions({
	ticketId,
	actionId,
	replyDraft,
	selectedActionType,
}: TicketDetailActionsProps) {
	const router = useRouter();
	const [mode, setMode] = useState<Mode>("idle");
	const [draft, setDraft] = useState(replyDraft ?? "");
	const [isPending, startTransition] = useTransition();
	const containerRef = useRef<HTMLDivElement>(null);

	function handleHandleYourself() {
		if (!actionId) return;
		startTransition(async () => {
			await confirmTicketAction(ticketId, actionId);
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

	// "Change" in the detected-reason card opens the same picker as "Do something else".
	useEffect(() => {
		function onOpenPicker() {
			setMode("choosing_action");
			containerRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
		}
		window.addEventListener(OPEN_ACTION_PICKER_EVENT, onOpenPicker);
		return () => window.removeEventListener(OPEN_ACTION_PICKER_EVENT, onOpenPicker);
	}, []);

	// Keyboard shortcuts: A / E / O / S, matching the hints in the mockup.
	// Ignored while typing in an input/textarea (e.g. the reply editor or search box).
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			const target = event.target as HTMLElement;
			const isTyping = target.tagName === "INPUT" || target.tagName === "TEXTAREA";
			if (isTyping) return;

			switch (event.key.toLowerCase()) {
				case "a":
					handleHandleYourself();
					break;
				case "e":
					setMode("editing_reply");
					break;
				case "o":
					setMode((current) => (current === "choosing_action" ? "idle" : "choosing_action"));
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
	}, [actionId, draft]);

	return (
		<div ref={containerRef} className="sticky bottom-0 border-t border-zinc-200 bg-white">
			{mode === "editing_reply" && (
				<div className="border-b border-zinc-200 bg-zinc-50 px-6 py-4">
					<textarea
						value={draft}
						onChange={(event) => setDraft(event.target.value)}
						rows={4}
						className="w-full resize-none rounded-lg border border-zinc-200 bg-white p-3 text-sm text-black outline-none focus:border-zinc-400"
						placeholder="Write the reply we'll send…"
					/>
					<div className="mt-2 flex justify-end gap-2">
						<button
							type="button"
							onClick={() => setMode("idle")}
							className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-[13px] font-medium text-zinc-600 hover:bg-zinc-50">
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
				<div className="border-b border-zinc-200 bg-white px-6 py-3">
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

			<div className="flex items-center gap-2 bg-black px-6 py-3">
				<button
					type="button"
					data-hotkey="a"
					disabled={isPending || !actionId}
					onClick={handleHandleYourself}
					className="flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-[13px] font-semibold text-black transition-colors hover:bg-zinc-100 disabled:opacity-50">
					<CheckIcon className="h-3.5 w-3.5" />
					Handle this yourself
					<kbd className="ml-1 rounded border border-zinc-200 px-1 font-mono text-[10px] text-zinc-400">A</kbd>
				</button>

				<button
					type="button"
					onClick={() => setMode(mode === "editing_reply" ? "idle" : "editing_reply")}
					className="flex items-center gap-1.5 rounded-lg border border-zinc-600 px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-zinc-800">
					Edit the reply
					<kbd className="ml-1 rounded border border-zinc-600 px-1 font-mono text-[10px] text-zinc-400">E</kbd>
				</button>

				<button
					type="button"
					onClick={() => setMode(mode === "choosing_action" ? "idle" : "choosing_action")}
					className="flex items-center gap-1.5 rounded-lg border border-red-400/60 px-3.5 py-2 text-[13px] font-medium text-red-400 transition-colors hover:bg-red-950/30">
					Do something else
					<kbd className="ml-1 rounded border border-red-400/60 px-1 font-mono text-[10px] text-red-400/80">O</kbd>
				</button>

				<button
					type="button"
					disabled={isPending}
					onClick={handleDefer}
					className="flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium text-zinc-400 transition-colors hover:text-white disabled:opacity-50">
					Come back to this
					<kbd className="ml-1 rounded border border-zinc-700 px-1 font-mono text-[10px] text-zinc-500">S</kbd>
				</button>

				<div className="ml-auto hidden items-center gap-3 text-[11px] text-zinc-500 md:flex">
					<span>
						<kbd className="rounded border border-zinc-700 px-1 font-mono text-[10px]">J</kbd>{" "}
						<kbd className="rounded border border-zinc-700 px-1 font-mono text-[10px]">K</kbd> move
					</span>
					<span>
						<kbd className="rounded border border-zinc-700 px-1 font-mono text-[10px]">X</kbd> select
					</span>
					<span>
						<kbd className="rounded border border-zinc-700 px-1 font-mono text-[10px]">/</kbd> search
					</span>
					<span>
						<kbd className="rounded border border-zinc-700 px-1 font-mono text-[10px]">Esc</kbd> back
					</span>
				</div>
			</div>
		</div>
	);
}
