"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronDownIcon, FilterIcon, SortIcon } from "../_shared/icons";
import {
	DEFAULT_WORKFLOW_LIST_QUERY,
	WORKFLOW_MATCHES,
	WORKFLOW_MATCH_LABELS,
	WORKFLOW_SORTS,
	WORKFLOW_SORT_LABELS,
	WORKFLOW_STATUSES,
	WORKFLOW_STATUS_LABELS,
	WORKFLOW_TYPES,
	WORKFLOW_TYPE_LABELS,
	workflowListFiltersActive,
	workflowListHref,
	type WorkflowListQuery,
	type WorkflowMatchFilter,
	type WorkflowSort,
	type WorkflowStatusFilter,
	type WorkflowTypeFilter,
} from "./list-params";

export function WorkflowListControls({ query }: { query: WorkflowListQuery }) {
	const router = useRouter();
	const rootRef = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState<"sort" | "filter" | null>(null);
	const [draft, setDraft] = useState(query);
	const filterActive = workflowListFiltersActive(query);
	const sortActive = query.sort !== DEFAULT_WORKFLOW_LIST_QUERY.sort;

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

	function replace(next: WorkflowListQuery) {
		router.replace(workflowListHref(next), { scroll: false });
	}

	function toggle(next: "sort" | "filter") {
		if (open === next) {
			setOpen(null);
			return;
		}
		if (next === "filter") setDraft(query);
		setOpen(next);
	}

	return (
		<div ref={rootRef} className="relative flex shrink-0 items-center gap-0.5">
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
				<div className="absolute right-0 top-full z-30 mt-1 w-64 rounded-xl border border-zinc-200 bg-surface p-3 text-foreground shadow-lg">
					<FieldSelect
						label="Sort by"
						value={query.sort}
						onChange={(value) => {
							replace({ ...query, sort: value as WorkflowSort });
						}}>
						{WORKFLOW_SORTS.map((sort) => (
							<option key={sort} value={sort}>
								{WORKFLOW_SORT_LABELS[sort]}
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
						replace(draft);
						setOpen(null);
					}}>
					<div className="border-b border-zinc-100 px-3 py-2.5">
						<p className="text-[13px] font-semibold text-foreground">Filter</p>
						<p className="mt-0.5 text-[12px] leading-4 text-zinc-500">
							Choose which workflows this list should include.
						</p>
					</div>
					<div className="space-y-2.5 px-3 py-3">
						<FieldSelect
							label="Status"
							value={draft.status}
							onChange={(status) =>
								setDraft((prev) => ({
									...prev,
									status: status as WorkflowStatusFilter,
								}))
							}>
							{WORKFLOW_STATUSES.map((status) => (
								<option key={status} value={status}>
									{WORKFLOW_STATUS_LABELS[status]}
								</option>
							))}
						</FieldSelect>
						<FieldSelect
							label="Workflow"
							value={draft.type}
							onChange={(type) =>
								setDraft((prev) => ({
									...prev,
									type: type as WorkflowTypeFilter,
								}))
							}>
							{WORKFLOW_TYPES.map((type) => (
								<option key={type} value={type}>
									{WORKFLOW_TYPE_LABELS[type]}
								</option>
							))}
						</FieldSelect>
						<FieldSelect
							label="Shopify order"
							value={draft.match}
							onChange={(match) =>
								setDraft((prev) => ({
									...prev,
									match: match as WorkflowMatchFilter,
								}))
							}>
							{WORKFLOW_MATCHES.map((match) => (
								<option key={match} value={match}>
									{WORKFLOW_MATCH_LABELS[match]}
								</option>
							))}
						</FieldSelect>
					</div>
					<div className="flex items-center justify-end gap-2 border-t border-zinc-100 px-3 py-2.5">
						<button
							type="button"
							onClick={() => {
								const cleared = {
									...DEFAULT_WORKFLOW_LIST_QUERY,
									sort: query.sort,
								};
								setDraft(cleared);
								replace(cleared);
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
	children,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<label className="block" htmlFor={id}>
			<span className="mb-1 block text-[11px] font-medium tracking-tight text-zinc-500">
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
