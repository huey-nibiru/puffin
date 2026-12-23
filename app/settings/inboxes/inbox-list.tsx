"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, Filter, Mail, MoreHorizontal, Search, X } from "lucide-react";
import { deleteInboxAction } from "./actions";
import type { InboxListRow } from "@/lib/inboxes/service";

const FILTERS = [
	{ id: "all", label: "All" },
	{ id: "connected", label: "Connected" },
	{ id: "incomplete", label: "Incomplete" },
	{ id: "disconnected", label: "Disconnected" },
] as const;

export function InboxList({
	rows,
	counts,
	canEdit,
}: {
	rows: InboxListRow[];
	counts: { all: number; connected: number; incomplete: number; disconnected: number };
	canEdit: boolean;
}) {
	const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
	const [query, setQuery] = useState("");
	const [searching, setSearching] = useState(false);
	const [sortAsc, setSortAsc] = useState(true);
	const [menu, setMenu] = useState<string | null>(null);
	const [pendingDelete, setPendingDelete] = useState<InboxListRow | null>(null);

	const visible = useMemo(() => {
		const needle = query.trim().toLowerCase();
		const filtered = rows.filter((row) => {
			if (filter !== "all" && row.status !== filter) return false;
			if (!needle) return true;
			return `${row.name} ${row.emailAddress ?? ""}`.toLowerCase().includes(needle);
		});
		filtered.sort((a, b) => a.name.localeCompare(b.name) * (sortAsc ? 1 : -1));
		return filtered;
	}, [rows, filter, query, sortAsc]);

	return (
		<div>
			<div className="mt-5 flex flex-wrap items-center gap-2">
				{FILTERS.map((item) => {
					const active = filter === item.id;
					const count = counts[item.id];
					return (
						<button
							key={item.id}
							type="button"
							onClick={() => setFilter(item.id)}
							className={`rounded-full px-3 py-1 text-xs font-medium ${
								active
									? "bg-accent text-accent-foreground"
									: "border border-zinc-200 bg-surface text-foreground hover:bg-zinc-50"
							}`}>
							{item.label}
							{count ? ` ${count}` : ""}
						</button>
					);
				})}
				<div className="ml-auto flex items-center gap-1">
					{searching ? (
						<input
							autoFocus
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							placeholder="Search inboxes"
							className="h-8 w-40 rounded-md border border-zinc-300 bg-surface px-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-accent"
						/>
					) : null}
					<button type="button" aria-label="Search" className="rounded-md p-1.5 hover:bg-zinc-100" onClick={() => setSearching((open) => !open)}>
						<Search className="h-4 w-4" />
					</button>
					<button type="button" aria-label="Filter" className="rounded-md p-1.5 hover:bg-zinc-100" onClick={() => setFilter("all")}>
						<Filter className="h-4 w-4" />
					</button>
					<button type="button" aria-label="Sort" className="rounded-md p-1.5 hover:bg-zinc-100" onClick={() => setSortAsc((value) => !value)}>
						<ArrowUp className={`h-4 w-4 ${sortAsc ? "" : "rotate-180"}`} />
					</button>
				</div>
			</div>
			<div className="mt-3 overflow-hidden rounded-lg border border-zinc-200 bg-surface shadow-sm">
				<table className="w-full text-left text-[13px]">
					<thead className="border-b border-zinc-100 text-[11px] font-medium text-zinc-500">
						<tr>
							<th className="px-4 py-2 font-medium">
								<button type="button" className="inline-flex items-center gap-1" onClick={() => setSortAsc((value) => !value)}>
									Inbox <ArrowUp className={`h-3 w-3 ${sortAsc ? "" : "rotate-180"}`} />
								</button>
							</th>
							<th className="px-3 py-2 font-medium">Account</th>
							<th className="px-3 py-2 font-medium">Platform</th>
							<th className="px-3 py-2 font-medium">Channel</th>
							<th className="px-3 py-2 font-medium">Status</th>
							<th className="w-10 px-2 py-2" />
						</tr>
					</thead>
					<tbody>
						{visible.length === 0 ? (
							<tr>
								<td colSpan={6} className="px-4 py-8 text-center text-sm text-zinc-500">
									No inboxes in this view.
								</td>
							</tr>
						) : (
							visible.map((row) => (
								<tr key={row.id} className="border-t border-zinc-100">
									<td className="px-4 py-3">
										<Link href={`/settings/inboxes/${row.id}`} className="font-medium text-foreground hover:underline">
											{row.name}
										</Link>
									</td>
									<td className="px-3 py-3 text-zinc-600">{row.emailAddress ?? "—"}</td>
									<td className="px-3 py-3 text-zinc-500">
										<Mail className="h-4 w-4" />
									</td>
									<td className="px-3 py-3">
										<span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
											{row.channelType === "email" ? "Email" : row.channelType}
										</span>
									</td>
									<td className="px-3 py-3">
										<StatusPill status={row.status} />
									</td>
									<td className="px-2 py-3">
										<RowMenu
											row={row}
											open={menu === row.id}
											canEdit={canEdit}
											onOpen={() => setMenu(row.id)}
											onClose={() => setMenu(null)}
											onDelete={() => {
												setMenu(null);
												setPendingDelete(row);
											}}
										/>
									</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			</div>
			{pendingDelete ? (
				<DeleteInboxDialog inbox={pendingDelete} onClose={() => setPendingDelete(null)} />
			) : null}
		</div>
	);
}

function RowMenu({
	row,
	open,
	canEdit,
	onOpen,
	onClose,
	onDelete,
}: {
	row: InboxListRow;
	open: boolean;
	canEdit: boolean;
	onOpen: () => void;
	onClose: () => void;
	onDelete: () => void;
}) {
	const buttonRef = useRef<HTMLButtonElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);
	const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

	useLayoutEffect(() => {
		if (!open) return;
		function place() {
			const rect = buttonRef.current?.getBoundingClientRect();
			if (!rect) return;
			const width = 160;
			const height = menuRef.current?.offsetHeight ?? 72;
			const below = window.innerHeight - rect.bottom;
			const top = below < height + 12 ? Math.max(8, rect.top - height - 4) : rect.bottom + 4;
			setCoords({ top, left: Math.max(8, rect.right - width) });
		}
		place();
		window.addEventListener("resize", place);
		window.addEventListener("scroll", place, true);
		return () => {
			window.removeEventListener("resize", place);
			window.removeEventListener("scroll", place, true);
		};
	}, [open]);

	useEffect(() => {
		if (!open) return;
		function onPointer(event: MouseEvent) {
			const target = event.target as Node;
			if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
			onClose();
		}
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape") onClose();
		}
		document.addEventListener("mousedown", onPointer);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onPointer);
			document.removeEventListener("keydown", onKey);
		};
	}, [open, onClose]);

	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				aria-label={`${row.name} actions`}
				aria-expanded={open}
				className="rounded-md p-1 hover:bg-zinc-100"
				onClick={() => (open ? onClose() : onOpen())}>
				<MoreHorizontal className="h-4 w-4" />
			</button>
			{open
				? createPortal(
						<div
							ref={menuRef}
							className="settings-ui fixed z-50 w-40 rounded-lg border border-zinc-200 bg-surface py-1 text-xs text-foreground shadow-lg"
							style={{
								top: coords?.top ?? 0,
								left: coords?.left ?? 0,
								visibility: coords ? "visible" : "hidden",
							}}>
							<Link href={`/settings/inboxes/${row.id}`} className="block px-3 py-1.5 hover:bg-zinc-100" onClick={onClose}>
								Inbox settings
							</Link>
							{canEdit ? (
								<button type="button" className="block w-full px-3 py-1.5 text-left text-red-600 hover:bg-zinc-100" onClick={onDelete}>
									Delete
								</button>
							) : null}
						</div>,
						document.body,
					)
				: null}
		</>
	);
}

function DeleteInboxDialog({ inbox, onClose }: { inbox: InboxListRow; onClose: () => void }) {
	const titleId = useId();
	const router = useRouter();
	const inputRef = useRef<HTMLInputElement>(null);
	const [confirmation, setConfirmation] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [pending, startTransition] = useTransition();
	const confirmed = confirmation === "DELETE";

	useEffect(() => {
		inputRef.current?.focus();
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape" && !pending) onClose();
		}
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [onClose, pending]);

	return createPortal(
		<div className="settings-ui fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4" onMouseDown={onClose}>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				className="w-full max-w-[440px] rounded-xl bg-surface p-5 text-foreground shadow-xl"
				onMouseDown={(event) => event.stopPropagation()}>
				<div className="flex items-start justify-between gap-3">
					<h2 id={titleId} className="text-sm font-semibold text-foreground">
						Delete inbox
					</h2>
					<button
						type="button"
						aria-label="Close"
						className="rounded-full border border-zinc-200 p-1 text-zinc-500 hover:bg-zinc-50"
						onClick={onClose}>
						<X className="h-3.5 w-3.5" />
					</button>
				</div>
				<p className="mt-4 text-sm leading-6 text-zinc-700">
					This permanently deletes the inbox and all its messages. You can&apos;t undo this.
				</p>
				<form
					className="mt-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (!confirmed || pending) return;
						const formData = new FormData(event.currentTarget);
						startTransition(async () => {
							setError(null);
							const result = await deleteInboxAction(inbox.id, formData);
							if (result.ok) {
								onClose();
								router.refresh();
								return;
							}
							setError(result.error ?? "Could not delete this inbox.");
						});
					}}>
					<label className="text-sm font-medium text-foreground" htmlFor={`${titleId}-confirm`}>
						Type &quot;DELETE&quot; to confirm
					</label>
					<input
						ref={inputRef}
						id={`${titleId}-confirm`}
						name="confirmation"
						value={confirmation}
						onChange={(event) => setConfirmation(event.target.value)}
						autoComplete="off"
						className="mt-2 w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-accent"
					/>
					{error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
					<div className="mt-5 flex justify-end gap-2">
						<button
							type="button"
							className="rounded-full border border-zinc-300 px-4 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
							onClick={onClose}>
							Cancel
						</button>
						<button
							type="submit"
							disabled={!confirmed || pending}
							className="rounded-full px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:text-zinc-300 disabled:hover:bg-transparent">
							{pending ? "Deleting…" : "Delete inbox"}
						</button>
					</div>
				</form>
			</div>
		</div>,
		document.body,
	);
}

function StatusPill({ status }: { status: InboxListRow["status"] }) {
	const label = status === "connected" ? "Connected" : status === "disconnected" ? "Disconnected" : "Incomplete";
	const dot = status === "connected" ? "bg-emerald-500" : status === "disconnected" ? "bg-zinc-400" : "bg-amber-400";
	return (
		<span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
			<span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
			{label}
		</span>
	);
}
