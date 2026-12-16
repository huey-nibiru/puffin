"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
	Check,
	ChevronDown,
	MoreHorizontal,
	Plus,
	SlidersHorizontal,
	X,
} from "lucide-react";
import { FilterIcon } from "@/app/ticket-queue/_shared/icons";
import {
	isAllConversationsLocation,
	isOpenTicketsLocation,
	mailListHref,
	type MailListLocation,
} from "./open-mail-params";
import { useInboxUi } from "./inbox-ui-context";
import type { InboxParams, InboxSort, MailSortField } from "@/app/email/types";
import { MAIL_SORT_FIELD_LABELS, MAIL_SORT_FIELDS } from "@/app/email/types";
import {
	FILTER_FIELDS,
	FILTER_OPERATOR_LABELS,
	INBOX_STATUSES,
	INBOX_STATUS_LABELS,
	STATUS_FILTER_VALUES,
	decodeInboxFilters,
	defaultFilterRow,
	encodeInboxFilters,
	filterBadgeCount,
	operatorsFor,
	type FilterRow,
	type InboxStatusId,
	type InboxTab,
} from "@/lib/conversations/inbox-ui";

const TABS: { id: InboxTab; label: string }[] = [
	{ id: "mine", label: "Mine" },
	{ id: "unassigned", label: "Unassigned" },
	{ id: "all", label: "All" },
];

export function InboxToolbar({
	params,
	location,
	title = "Conversations",
}: {
	params: InboxParams;
	location: MailListLocation;
	title?: string;
}) {
	const router = useRouter();
	const ui = useInboxUi();
	const [moreOpen, setMoreOpen] = useState(false);
	const [statusOpen, setStatusOpen] = useState(false);
	const [displayOpen, setDisplayOpen] = useState(false);
	const [filterOpen, setFilterOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const rows = decodeInboxFilters(params.filters);
	const badge = filterBadgeCount(rows);
	const tabs = isAllConversationsLocation(location)
		? []
		: isOpenTicketsLocation(location)
			? TABS.filter((item) => item.id !== "all")
			: TABS;

	useEffect(() => {
		function onPointer(event: PointerEvent) {
			if (!rootRef.current?.contains(event.target as Node)) {
				setMoreOpen(false);
				setStatusOpen(false);
				setDisplayOpen(false);
			}
		}
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setMoreOpen(false);
				setStatusOpen(false);
				setDisplayOpen(false);
				setFilterOpen(false);
			}
		}
		document.addEventListener("pointerdown", onPointer);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onPointer);
			document.removeEventListener("keydown", onKey);
		};
	}, []);

	function goSort(sortBy: MailSortField, sort: InboxSort = params.sort) {
		router.replace(mailListHref(location, params, { sortBy, sort, page: 1 }), {
			scroll: false,
		});
	}

	return (
		<div ref={rootRef} className="shrink-0 border-b border-zinc-300 px-3 pb-2 pt-3">
			<div className="flex items-center gap-2">
				<h1 className="min-w-0 truncate text-[15px] font-medium text-foreground">
					{title}
				</h1>
				<div className="relative">
					<button
						type="button"
						aria-label="More actions"
						title="More actions"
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
								className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100"
								onClick={() => {
									window.dispatchEvent(
										new CustomEvent("puffin:inbox-select-all"),
									);
									setMoreOpen(false);
								}}>
								Select all
								<span className="text-zinc-400">⌘A</span>
							</button>
							<button
								type="button"
								role="menuitem"
								className="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100"
								onClick={() => {
									ui.markAllSeen();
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
						className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-[12px] font-medium text-zinc-800 shadow-[0_1px_2px_rgba(24,24,27,0.06)]">
						<span className="h-2 w-2 rounded-full bg-accent" />
						{INBOX_STATUS_LABELS[ui.status]}
						<ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
					</button>
					{statusOpen ? (
						<div
							role="menu"
							className="absolute left-0 top-full z-30 mt-1 w-44 rounded-xl bg-surface p-1 text-[12px] shadow-[0_8px_24px_rgba(24,24,27,0.12)]">
							{INBOX_STATUSES.map((status) => (
								<button
									key={status}
									type="button"
									role="menuitem"
									className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100"
									onClick={() => {
										setStatusOpen(false);
										router.push(ui.statusHrefs[status]);
									}}>
									<span className="inline-flex h-3.5 w-3.5 items-center justify-center">
										{ui.status === status ? (
											<Check className="h-3.5 w-3.5" />
										) : null}
									</span>
									{INBOX_STATUS_LABELS[status]}
								</button>
							))}
						</div>
					) : null}
				</div>
				<div className="ml-auto flex items-center gap-1">
					<button
						type="button"
						aria-label="Filter conversations"
						title="Filter conversations"
						onClick={() => setFilterOpen(true)}
						className="relative inline-flex h-7 w-7 items-center justify-center rounded-full text-zinc-500 hover:bg-surface">
						<FilterIcon className="h-3.5 w-3.5" />
						{badge > 0 ? (
							<span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-semibold text-background">
								{badge}
							</span>
						) : null}
					</button>
					<div className="relative">
						<button
							type="button"
							aria-label="Display options"
							title="Display options"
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
							<DisplayPopover
								params={params}
								onSort={goSort}
								onClose={() => setDisplayOpen(false)}
							/>
						) : null}
					</div>
				</div>
			</div>
			{tabs.length > 0 ? (
				<div
					className="mt-2 flex items-center gap-1"
					role="tablist"
					aria-label="Assignment">
					{tabs.map((item) => {
						const selected = ui.tab === item.id;
						return (
							<a
								key={item.id}
								href={ui.tabHrefs[item.id]}
								role="tab"
								aria-selected={selected}
								className={`rounded-full px-2.5 py-1 text-[12px] font-medium ${
									selected
										? "bg-surface text-foreground shadow-[0_1px_2px_rgba(24,24,27,0.05)]"
										: "text-zinc-500 hover:bg-surface/70"
								}`}>
								{item.label}
								{selected ? (
									<span className="ml-1 text-zinc-400">{ui.total}</span>
								) : null}
							</a>
						);
					})}
				</div>
			) : null}
			{filterOpen ? (
				<FilterDialog
					initial={rows.length > 0 ? rows : [defaultFilterRow()]}
					onClose={() => setFilterOpen(false)}
					onApply={(next) => {
						const encoded = encodeInboxFilters(next);
						const statusRow = next.find(
							(row) => row.field === "status" && row.operator === "eq",
						);
						const href = statusRow
							? ui.statusHrefs[statusValueToId(statusRow.value)]
							: mailListHref(location, params, { page: 1 });
						const url = new URL(href, "http://localhost");
						if (encoded && filterBadgeCount(next) > 0)
							url.searchParams.set("filters", encoded);
						else url.searchParams.delete("filters");
						setFilterOpen(false);
						router.push(
							`${url.pathname}?${url.searchParams.toString()}`.replace(
								/\?$/,
								"",
							),
						);
					}}
				/>
			) : null}
		</div>
	);
}

function statusValueToId(value: string): InboxStatusId {
	if (
		value === "pending" ||
		value === "resolved" ||
		value === "hidden" ||
		value === "spam" ||
		value === "all" ||
		value === "open"
	) {
		return value;
	}
	return "open";
}

function DisplayPopover({
	params,
	onSort,
	onClose,
}: {
	params: InboxParams;
	onSort: (sortBy: MailSortField, sort?: InboxSort) => void;
	onClose: () => void;
}) {
	const ui = useInboxUi();
	const [sortOpen, setSortOpen] = useState(false);
	const sortBy = params.sortBy ?? "activity";
	return (
		<div className="absolute right-0 top-full z-30 mt-1 w-72 rounded-xl bg-surface p-3 text-[12px] text-zinc-800 shadow-[0_8px_24px_rgba(24,24,27,0.12)]">
			<OptionRow label="Layout">
				<Segment
					value={ui.display.layout}
					options={[
						{ id: "split", label: "Split" },
						{ id: "list", label: "List" },
					]}
					onChange={(layout) => ui.setDisplay({ layout })}
				/>
			</OptionRow>
			<OptionRow label="Rows">
				<Segment
					value={ui.display.rows}
					options={[
						{ id: "compact", label: "Compact" },
						{ id: "detailed", label: "Detailed" },
					]}
					onChange={(rows) => ui.setDisplay({ rows })}
				/>
			</OptionRow>
			<OptionRow label="Group by">
				<Segment
					value={ui.display.groupBy}
					options={[
						{ id: "none", label: "None" },
						{ id: "customer", label: "Customer" },
					]}
					onChange={(groupBy) => ui.setDisplay({ groupBy })}
				/>
			</OptionRow>
			<div className="relative mt-2">
				<button
					type="button"
					className="flex w-full items-center justify-between rounded-lg px-1 py-1.5 hover:bg-zinc-50"
					onClick={() => setSortOpen((open) => !open)}>
					<span>Sort by</span>
					<span className="text-zinc-500">
						{MAIL_SORT_FIELD_LABELS[sortBy]}
					</span>
				</button>
				{sortOpen ? (
					<div className="absolute right-0 top-full z-10 w-44 rounded-lg bg-surface p-1 shadow-lg">
						{MAIL_SORT_FIELDS.map((field) => (
							<button
								key={field}
								type="button"
								className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left hover:bg-zinc-100"
								onClick={() => {
									onSort(field);
									setSortOpen(false);
									onClose();
								}}>
								{MAIL_SORT_FIELD_LABELS[field]}
								{sortBy === field ? <Check className="h-3.5 w-3.5" /> : null}
							</button>
						))}
					</div>
				) : null}
			</div>
			<OptionRow label="Order">
				<Segment
					value={params.sort}
					options={[
						{ id: "newest", label: "Newest first" },
						{ id: "oldest", label: "Oldest first" },
					]}
					onChange={(sort) => onSort(sortBy, sort)}
				/>
			</OptionRow>
			<p className="mb-1 mt-3 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				Show on cards
			</p>
			<Switch
				label="Ticket number"
				checked={ui.display.showTicket}
				onChange={(showTicket) => ui.setDisplay({ showTicket })}
			/>
			<Switch
				label="Contact reason"
				checked={ui.display.showReason}
				onChange={(showReason) => ui.setDisplay({ showReason })}
			/>
			<Switch
				label="Labels"
				checked={ui.display.showLabels}
				onChange={(showLabels) => ui.setDisplay({ showLabels })}
			/>
		</div>
	);
}

function OptionRow({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<div className="mt-2 flex items-center justify-between gap-2">
			<span>{label}</span>
			{children}
		</div>
	);
}

function Segment<T extends string>({
	value,
	options,
	onChange,
}: {
	value: T;
	options: { id: T; label: string }[];
	onChange: (value: T) => void;
}) {
	return (
		<div className="flex rounded-full bg-zinc-100 p-0.5">
			{options.map((option) => (
				<button
					key={option.id}
					type="button"
					aria-pressed={value === option.id}
					onClick={() => onChange(option.id)}
					className={`rounded-full px-2 py-1 ${value === option.id ? "bg-surface font-medium shadow-sm" : "text-zinc-500"}`}>
					{option.label}
				</button>
			))}
		</div>
	);
}

function Switch({
	label,
	checked,
	onChange,
}: {
	label: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
}) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			onClick={() => onChange(!checked)}
			className="flex w-full items-center justify-between py-1.5">
			<span>{label}</span>
			<span
				className={`relative h-5 w-8 rounded-full ${checked ? "bg-accent" : "bg-zinc-300"}`}>
				<span
					className={`absolute top-0.5 h-4 w-4 rounded-full bg-surface transition-transform ${checked ? "left-3.5" : "left-0.5"}`}
				/>
			</span>
		</button>
	);
}

function FilterDialog({
	initial,
	onClose,
	onApply,
}: {
	initial: FilterRow[];
	onClose: () => void;
	onApply: (rows: FilterRow[]) => void;
}) {
	const titleId = useId();
	const [rows, setRows] = useState(initial);
	const [query, setQuery] = useState("");
	const [openField, setOpenField] = useState<number | null>(null);
	const fields = FILTER_FIELDS.filter((field) =>
		field.label.toLowerCase().includes(query.trim().toLowerCase()),
	);

	function update(index: number, patch: Partial<FilterRow>) {
		setRows((current) =>
			current.map((row, rowIndex) =>
				rowIndex === index ? { ...row, ...patch } : row,
			),
		);
	}

	function updateField(index: number, fieldId: string) {
		const field = FILTER_FIELDS.find((item) => item.id === fieldId);
		const operator = field ? (operatorsFor(field.kind)[0] ?? "eq") : "eq";
		update(index, {
			field: fieldId,
			operator,
			value: field?.kind === "status" ? "open" : "",
		});
		setOpenField(null);
	}

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4"
			role="presentation"
			onMouseDown={onClose}>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				className="flex max-h-[min(40rem,calc(100vh-2rem))] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_16px_48px_rgba(24,24,27,0.18)]"
				onMouseDown={(event) => event.stopPropagation()}>
				<div className="flex items-center justify-between px-4 py-3">
					<h2 id={titleId} className="text-[15px] font-medium">
						Filter conversations
					</h2>
					<button
						type="button"
						aria-label="Close"
						onClick={onClose}
						className="rounded-full p-1 hover:bg-zinc-100">
						<X className="h-4 w-4" />
					</button>
				</div>
				<div
					className="min-h-48 flex-1 space-y-2 overflow-y-auto px-4 py-3"
					style={{
						backgroundImage:
							"radial-gradient(circle, color-mix(in srgb, var(--foreground) 22%, transparent) 1px, transparent 1px)",
						backgroundSize: "18px 18px",
					}}>
					{rows.map((row, index) => {
						const field =
							FILTER_FIELDS.find((item) => item.id === row.field) ??
							FILTER_FIELDS[0];
						const operators = operatorsFor(field.kind);
						return (
							<div
								key={index}
								className="flex items-center gap-2 rounded-xl bg-surface/90 p-2 shadow-sm">
								<div className="relative min-w-0 flex-1">
									<button
										type="button"
										className="w-full rounded-lg border border-zinc-200 bg-surface px-2 py-1.5 text-left"
										onClick={() => {
											setOpenField(openField === index ? null : index);
											setQuery("");
										}}>
										{field.label}
									</button>
									{openField === index ? (
										<div className="absolute left-0 top-full z-10 mt-1 w-64 rounded-xl bg-surface p-2 shadow-lg">
											<input
												autoFocus
												value={query}
												onChange={(event) => setQuery(event.target.value)}
												placeholder="Search filters"
												className="mb-1 w-full rounded-lg border border-zinc-200 px-2 py-1 outline-none"
											/>
											<div className="max-h-56 overflow-y-auto">
												<p className="px-1 py-1 text-[11px] uppercase text-zinc-400">
													Standard filters
												</p>
												{fields
													.filter((item) => item.group === "standard")
													.map((item) => (
														<FieldButton
															key={item.id}
															label={item.label}
															onClick={() => updateField(index, item.id)}
														/>
													))}
												<p className="px-1 py-1 text-[11px] uppercase text-zinc-400">
													Additional filters
												</p>
												{fields
													.filter((item) => item.group === "additional")
													.map((item) => (
														<FieldButton
															key={item.id}
															label={item.label}
															onClick={() => updateField(index, item.id)}
														/>
													))}
											</div>
										</div>
									) : null}
								</div>
								<select
									aria-label="Operator"
									value={row.operator}
									onChange={(event) =>
										update(index, {
											operator: event.target.value as FilterRow["operator"],
										})
									}
									className="rounded-lg border border-zinc-200 bg-surface px-2 py-1.5">
									{operators.map((operator) => (
										<option key={operator} value={operator}>
											{FILTER_OPERATOR_LABELS[operator]}
										</option>
									))}
								</select>
								{field.kind === "status" ? (
									<select
										aria-label="Value"
										value={row.value}
										onChange={(event) =>
											update(index, { value: event.target.value })
										}
										className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-surface px-2 py-1.5">
										{STATUS_FILTER_VALUES.map((value) => (
											<option key={value} value={value}>
												{value[0]?.toUpperCase()}
												{value.slice(1)}
											</option>
										))}
									</select>
								) : (
									<input
										aria-label="Value"
										value={row.value}
										onChange={(event) =>
											update(index, { value: event.target.value })
										}
										className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-2 py-1.5 outline-none"
									/>
								)}
								<button
									type="button"
									aria-label="Remove filter"
									disabled={rows.length === 1}
									onClick={() =>
										setRows((current) =>
											current.filter((_, rowIndex) => rowIndex !== index),
										)
									}
									className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 disabled:opacity-30">
									<X className="h-3.5 w-3.5" />
								</button>
							</div>
						);
					})}
					<button
						type="button"
						onClick={() =>
							setRows((current) => [...current, defaultFilterRow()])
						}
						className="inline-flex items-center gap-1 rounded-full bg-foreground px-3 py-1.5 text-[12px] font-medium text-background">
						<Plus className="h-3.5 w-3.5" />
						Add filter
					</button>
				</div>
				<div className="flex justify-end gap-2 border-t border-zinc-100 px-4 py-3">
					<button
						type="button"
						onClick={onClose}
						className="rounded-lg px-3 py-1.5 text-[13px] hover:bg-zinc-100">
						Cancel
					</button>
					<button
						type="button"
						onClick={() => onApply(rows)}
						className="rounded-lg bg-foreground px-3 py-1.5 text-[13px] font-medium text-background">
						Apply filters
					</button>
				</div>
			</div>
		</div>
	);
}

function FieldButton({
	label,
	onClick,
}: {
	label: string;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className="block w-full rounded-md px-2 py-1.5 text-left hover:bg-zinc-100">
			{label}
		</button>
	);
}
