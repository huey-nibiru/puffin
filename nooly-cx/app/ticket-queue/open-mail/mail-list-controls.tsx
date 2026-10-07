"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { STATUS_LABELS as CLASSIFICATION_LABELS } from "@/app/email/params";
import {
	CLASSIFICATION_STATUSES,
	EMPTY_MAIL_TICKET_FILTER,
	MAIL_IGNORE_REASONS,
	MAIL_SORT_FIELDS,
	MAIL_SORT_FIELD_LABELS,
	type InboxParams,
	type InboxSort,
	type MailIgnoreReason,
	type MailPresence,
	type MailSortField,
	type MailTicketFilter,
} from "@/app/email/types";
import { ChevronDownIcon, FilterIcon, SortIcon } from "../_shared/icons";
import {
	CATEGORY_LABELS,
	PRIORITY_LABELS,
	STATUS_LABELS,
	VIEW_CATEGORIES,
	VIEW_PRIORITIES,
	VIEW_STATUSES,
	type ViewCategory,
	type ViewPriority,
	type ViewStatus,
} from "../queue/ticket-view-filters";
import { mailListHref, mailTicketFilterActive, type MailListLocation } from "./open-mail-params";

const IGNORE_LABELS: Record<Exclude<MailIgnoreReason, "any">, string> = {
	order_confirmation: "Order confirmation",
	marketing: "Marketing",
	spam: "Spam",
	vendor: "Vendor",
	out_of_office: "Out of office",
	duplicate: "Duplicate",
	other: "Other",
};

const ORDER_LABELS = ["Newest", "Oldest"] as const;

export function MailListControls({
	params,
	location,
}: {
	params: InboxParams;
	location: MailListLocation;
}) {
	const router = useRouter();
	const rootRef = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState<"sort" | "filter" | null>(null);
	const [draft, setDraft] = useState<MailTicketFilter>(
		params.ticketFilter ?? EMPTY_MAIL_TICKET_FILTER,
	);
	const sortBy = params.sortBy ?? "message";
	const filterActive = mailTicketFilterActive(params.ticketFilter);
	const sortActive = sortBy !== "message" || params.sort !== "newest";

	useEffect(() => {
		if (!open) return;
		function onPointerDown(event: PointerEvent) {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(null);
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") setOpen(null);
		}
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	function replace(patch: Partial<InboxParams>) {
		router.replace(mailListHref(location, params, { ...patch, page: 1 }), {
			scroll: false,
		});
	}

	function toggle(next: "sort" | "filter") {
		if (open === next) {
			setOpen(null);
			return;
		}
		if (next === "filter") {
			setDraft(params.ticketFilter ?? EMPTY_MAIL_TICKET_FILTER);
		}
		setOpen(next);
	}

	return (
		<div ref={rootRef} className="relative ml-auto flex shrink-0 items-center gap-0.5">
			<button
				type="button"
				aria-label="Sort"
				aria-expanded={open === "sort"}
				title="Sort"
				onClick={() => toggle("sort")}
				className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-zinc-100 ${
					open === "sort" || sortActive
						? "bg-zinc-100 text-foreground"
						: "text-zinc-500"
				}`}>
				<SortIcon className="h-3.5 w-3.5" />
			</button>
			<button
				type="button"
				aria-label={filterActive ? "Filter, active" : "Filter"}
				aria-expanded={open === "filter"}
				title="Filter"
				onClick={() => toggle("filter")}
				className={`relative inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-zinc-100 ${
					open === "filter" || filterActive
						? "bg-zinc-100 text-foreground"
						: "text-zinc-500"
				}`}>
				<FilterIcon className="h-3.5 w-3.5" />
				{filterActive && (
					<span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent" />
				)}
			</button>
			{open === "sort" && (
				<div className="absolute right-0 top-full z-30 mt-1 w-56 space-y-2.5 rounded-xl border border-zinc-200 bg-surface p-3 text-foreground shadow-lg">
					<FieldSelect
						label="Sort by"
						plain
						value={sortBy}
						onChange={(value) => replace({ sortBy: value as MailSortField })}>
						{MAIL_SORT_FIELDS.map((field) => (
							<option key={field} value={field}>
								{MAIL_SORT_FIELD_LABELS[field]}
							</option>
						))}
					</FieldSelect>
					<FieldSelect
						label="Order"
						plain
						value={params.sort}
						onChange={(value) => replace({ sort: value as InboxSort })}>
						{ORDER_LABELS.map((label) => (
							<option key={label} value={label === "Newest" ? "newest" : "oldest"}>
								{label}
							</option>
						))}
					</FieldSelect>
				</div>
			)}
			{open === "filter" && (
				<form
					className="absolute right-0 top-full z-30 mt-1 w-[min(18rem,calc(100vw-2rem))] rounded-xl border border-zinc-200 bg-surface text-foreground shadow-lg"
					onSubmit={(event) => {
						event.preventDefault();
						replace({ ticketFilter: draft });
						setOpen(null);
					}}>
					<div className="border-b border-zinc-100 px-3 py-2.5">
						<p className="text-[13px] font-semibold text-foreground">Filter</p>
						<p className="mt-0.5 text-[12px] leading-4 text-zinc-500">
							Choose which tickets this list should include.
						</p>
					</div>
					<div className="max-h-[min(24rem,calc(100dvh-8rem))] space-y-2.5 overflow-y-auto px-3 py-3">
						<FieldSelect
							label="priority"
							value={draft.priority}
							onChange={(priority) =>
								setDraft((prev) => ({ ...prev, priority: priority as ViewPriority }))
							}>
							{VIEW_PRIORITIES.map((priority) => (
								<option key={priority} value={priority}>
									{priority === "any" ? "Any" : PRIORITY_LABELS[priority]}
								</option>
							))}
						</FieldSelect>
						<FieldSelect
							label="status"
							value={draft.status}
							onChange={(status) =>
								setDraft((prev) => ({ ...prev, status: status as ViewStatus }))
							}>
							{VIEW_STATUSES.map((status) => (
								<option key={status} value={status}>
									{status === "any" ? "Any" : STATUS_LABELS[status]}
								</option>
							))}
						</FieldSelect>
						<FieldSelect
							label="category"
							value={draft.category}
							onChange={(category) =>
								setDraft((prev) => ({ ...prev, category: category as ViewCategory }))
							}>
							{VIEW_CATEGORIES.map((category) => (
								<option key={category} value={category}>
									{category === "any" ? "Any" : CATEGORY_LABELS[category]}
								</option>
							))}
						</FieldSelect>
						<FieldSelect
							label="classification_status"
							value={draft.classification}
							onChange={(classification) =>
								setDraft((prev) => ({
									...prev,
									classification: classification as MailTicketFilter["classification"],
								}))
							}>
							<option value="any">Any</option>
							{CLASSIFICATION_STATUSES.map((status) => (
								<option key={status} value={status}>
									{CLASSIFICATION_LABELS[status]}
								</option>
							))}
						</FieldSelect>
						<FieldSelect
							label="ignore_reason"
							value={draft.ignoreReason}
							onChange={(ignoreReason) =>
								setDraft((prev) => ({
									...prev,
									ignoreReason: ignoreReason as MailIgnoreReason,
								}))
							}>
							{MAIL_IGNORE_REASONS.map((reason) => (
								<option key={reason} value={reason}>
									{reason === "any" ? "Any" : IGNORE_LABELS[reason]}
								</option>
							))}
						</FieldSelect>
						<FieldSelect
							label="attachments"
							value={draft.attachments}
							onChange={(attachments) =>
								setDraft((prev) => ({
									...prev,
									attachments: attachments as MailPresence,
								}))
							}>
							<option value="any">Any</option>
							<option value="yes">Has attachments</option>
							<option value="no">No attachments</option>
						</FieldSelect>
						<FieldSelect
							label="order_id"
							value={draft.order}
							onChange={(order) =>
								setDraft((prev) => ({ ...prev, order: order as MailPresence }))
							}>
							<option value="any">Any</option>
							<option value="yes">Has order</option>
							<option value="no">No order</option>
						</FieldSelect>
					</div>
					<div className="flex items-center justify-end gap-2 border-t border-zinc-100 px-3 py-2.5">
						<button
							type="button"
							onClick={() => {
								setDraft(EMPTY_MAIL_TICKET_FILTER);
								replace({ ticketFilter: EMPTY_MAIL_TICKET_FILTER });
								setOpen(null);
							}}
							className="rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-zinc-600 transition-colors hover:bg-zinc-100">
							Clear
						</button>
						<button
							type="submit"
							className="rounded-lg bg-accent px-2.5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-accent-hover">
							Apply
						</button>
					</div>
				</form>
			)}
		</div>
	);
}

function FieldSelect({
	label,
	value,
	onChange,
	plain = false,
	children,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	plain?: boolean;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<label className="block" htmlFor={id}>
			<span
				className={`mb-1 block text-[11px] font-medium tracking-tight text-zinc-500 ${
					plain ? "" : "font-mono"
				}`}>
				{label}
			</span>
			<span className="relative block">
				<select
					id={id}
					value={value}
					onChange={(event) => onChange(event.target.value)}
					className="w-full appearance-none rounded-lg border border-zinc-200 bg-surface py-1.5 pl-2.5 pr-7 text-[13px] text-foreground outline-none transition-colors focus:border-zinc-400">
					{children}
				</select>
				<ChevronDownIcon className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
			</span>
		</label>
	);
}
