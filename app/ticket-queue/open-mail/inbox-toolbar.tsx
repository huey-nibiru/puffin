"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, MoreHorizontal, SlidersHorizontal } from "lucide-react";
import { MobileMenuButton } from "@/app/home/desk/shell";
import type { InboxParams } from "@/app/email/types";
import type { QueueView } from "../_shared/queue-types";
import { MailListControls } from "./mail-list-controls";
import {
	mailListHref,
	type MailAssignee,
	type MailListLocation,
} from "./open-mail-params";

const STATUSES: { id: string; label: string; view: QueueView | null }[] = [
	{ id: "open", label: "Open", view: "open" },
	{ id: "pending", label: "Pending", view: "snoozed" },
	{ id: "closed", label: "Closed", view: "closed" },
	{ id: "hidden", label: "Hidden", view: "trash" },
	{ id: "spam", label: "Spam", view: "spam" },
	{ id: "all", label: "All", view: null },
];

const TABS = [
	{ id: "mine", label: "Mine" },
	{ id: "unassigned", label: "Unassigned" },
	{ id: "all", label: "All" },
] as const;

function statusId(location: MailListLocation): string {
	if (location.filter?.status === "snoozed" || location.queueView === "snoozed") {
		return "pending";
	}
	if (location.filter?.status === "closed" || location.queueView === "closed") {
		return "closed";
	}
	if (location.filter?.status === "trash" || location.queueView === "trash") {
		return "hidden";
	}
	if (location.filter?.status === "spam" || location.queueView === "spam") {
		return "spam";
	}
	return "open";
}

function tabId(location: MailListLocation): "mine" | "unassigned" | "all" {
	if (location.assignee === "me") return "mine";
	if (location.assignee === "unassigned") return "unassigned";
	if (location.assignee === "any") {
		if (location.filter?.assigned_to === "unassigned") return "unassigned";
		if (location.filter?.assigned_to === "me" || location.queueView === "mine") return "mine";
		return "all";
	}
	if (location.filter?.assigned_to === "unassigned") return "unassigned";
	if (location.filter?.assigned_to === "me" || location.queueView === "mine") return "mine";
	return "all";
}

function statusView(location: MailListLocation): QueueView {
	return location.queueView === "mine" ? "open" : location.queueView;
}

export function InboxToolbar({
	params,
	location,
	title,
	total,
}: {
	params: InboxParams;
	location: MailListLocation;
	title: string;
	total: number;
}) {
	const router = useRouter();
	const [moreOpen, setMoreOpen] = useState(false);
	const [statusOpen, setStatusOpen] = useState(false);
	const [displayOpen, setDisplayOpen] = useState(false);
	const [detailed, setDetailed] = useState(true);
	const current = statusId(location);
	const tab = tabId(location);

	useEffect(() => {
		function onPointer(event: PointerEvent) {
			const target = event.target as HTMLElement | null;
			if (target?.closest("[data-inbox-menu]")) return;
			setMoreOpen(false);
			setStatusOpen(false);
			setDisplayOpen(false);
		}
		document.addEventListener("pointerdown", onPointer);
		return () => document.removeEventListener("pointerdown", onPointer);
	}, []);

	function go(next: { queueView?: QueueView; assignee?: MailAssignee }) {
		const href = mailListHref(
			{
				queueView: next.queueView ?? statusView(location),
				search: location.search,
				saved: null,
				filter: null,
				assignee: next.assignee ?? location.assignee ?? "any",
			},
			params,
			{ page: 1 },
		);
		router.push(href);
	}

	const label = STATUSES.find((item) => item.id === current)?.label ?? "Open";

	return (
		<div className="shrink-0 px-3 pt-3" data-inbox-menu>
			<div className="flex items-center gap-2">
				<MobileMenuButton />
				<h1 className="min-w-0 truncate text-[15px] font-medium text-foreground">{title}</h1>
				<div className="relative">
					<button
						type="button"
						aria-label="More actions"
						aria-expanded={moreOpen}
						onClick={() => {
							setMoreOpen((open) => !open);
							setStatusOpen(false);
							setDisplayOpen(false);
						}}
						className="inline-flex h-7 w-7 items-center justify-center rounded-full text-zinc-500 hover:bg-surface">
						<MoreHorizontal className="h-4 w-4" />
					</button>
					{moreOpen ? (
						<div
							role="menu"
							className="absolute left-0 top-full z-30 mt-1 w-52 rounded-xl bg-surface p-1 text-[12px] shadow-[0_8px_24px_rgba(24,24,27,0.12)]">
							<button
								type="button"
								role="menuitem"
								className="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100"
								onClick={() => {
									window.dispatchEvent(new CustomEvent("nooly:inbox-select-all"));
									setMoreOpen(false);
								}}>
								Select all
							</button>
							<button
								type="button"
								role="menuitem"
								className="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100"
								onClick={() => {
									window.dispatchEvent(new CustomEvent("nooly:inbox-mark-read"));
									setMoreOpen(false);
								}}>
								Mark all as read
							</button>
						</div>
					) : null}
				</div>
				<div className="relative">
					<button
						type="button"
						aria-haspopup="menu"
						aria-expanded={statusOpen}
						onClick={() => {
							setStatusOpen((open) => !open);
							setMoreOpen(false);
							setDisplayOpen(false);
						}}
						className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-[12px] font-medium text-foreground shadow-[0_1px_2px_rgba(24,24,27,0.06)]">
						<span className="h-2 w-2 rounded-full bg-accent" />
						{label}
						<ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
					</button>
					{statusOpen ? (
						<div
							role="menu"
							className="absolute left-0 top-full z-30 mt-1 w-44 rounded-xl bg-surface p-1 text-[12px] shadow-[0_8px_24px_rgba(24,24,27,0.12)]">
							{STATUSES.map((status) => (
								<button
									key={status.id}
									type="button"
									role="menuitem"
									className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100"
									onClick={() => {
										setStatusOpen(false);
										if (!status.view) return;
										go({ queueView: status.view });
									}}>
									<span className="inline-flex h-3.5 w-3.5 items-center justify-center">
										{current === status.id ? <Check className="h-3.5 w-3.5" /> : null}
									</span>
									{status.label}
								</button>
							))}
						</div>
					) : null}
				</div>
				<div className="ml-auto flex items-center gap-1">
					<MailListControls params={params} location={location} />
					<div className="relative">
						<button
							type="button"
							aria-label="Display options"
							aria-expanded={displayOpen}
							onClick={() => {
								setDisplayOpen((open) => !open);
								setMoreOpen(false);
								setStatusOpen(false);
							}}
							className="inline-flex h-7 w-7 items-center justify-center rounded-full text-zinc-500 hover:bg-surface">
							<SlidersHorizontal className="h-3.5 w-3.5" />
						</button>
						{displayOpen ? (
							<div className="absolute right-0 top-full z-30 mt-1 w-44 rounded-xl bg-surface p-2 text-[12px] shadow-[0_8px_24px_rgba(24,24,27,0.12)]">
								<button
									type="button"
									className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-zinc-100"
									onClick={() => {
										const next = !detailed;
										setDetailed(next);
										window.dispatchEvent(
											new CustomEvent("nooly:inbox-detailed", { detail: next }),
										);
									}}>
									Detailed rows
									{detailed ? <Check className="h-3.5 w-3.5" /> : null}
								</button>
							</div>
						) : null}
					</div>
				</div>
			</div>
			<div className="mt-2 flex items-center gap-1" role="tablist" aria-label="Assignment">
				{TABS.map((item) => {
					const selected = tab === item.id;
					return (
						<button
							key={item.id}
							type="button"
							role="tab"
							aria-selected={selected}
							onClick={() => {
								const assignee: MailAssignee =
									item.id === "mine" ? "me" : item.id === "unassigned" ? "unassigned" : "any";
								go({ assignee });
							}}
							className={`rounded-full px-2.5 py-1 text-[12px] font-medium ${
								selected
									? "bg-surface text-foreground shadow-[0_1px_2px_rgba(24,24,27,0.05)]"
									: "text-zinc-500 hover:bg-surface/70"
							}`}>
							{item.label}
							{selected ? <span className="ml-1 text-zinc-400">{total}</span> : null}
						</button>
					);
				})}
			</div>
		</div>
	);
}
