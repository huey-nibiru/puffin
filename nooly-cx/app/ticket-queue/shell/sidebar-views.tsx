"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
	useEffect,
	useId,
	useRef,
	useState,
	type FormEvent,
	type MouseEvent,
	type ReactNode,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { countTicketsForView } from "../queue/count-ticket-view";
import { formatAssigneeName } from "../_shared/format";
import { ChevronDownIcon, CloseIcon } from "../_shared/icons";
import type { TicketAssignee } from "../_shared/queue-types";
import {
	CATEGORY_LABELS,
	EMPTY_TICKET_VIEW_FILTER,
	PRIORITY_LABELS,
	STATUS_LABELS,
	VIEW_CATEGORIES,
	VIEW_ICONS,
	VIEW_PRIORITIES,
	VIEW_STATUSES,
	hrefForSavedView,
	iconForFilter,
	isSavedTicketView,
	isTicketViewFilter,
	sanitizeViewName,
	type SavedTicketView,
	type TicketViewFilter,
	type TicketViewIcon,
	type ViewCategory,
	type ViewPriority,
	type ViewStatus,
} from "../queue/ticket-view-filters";

const VIEWS_STORAGE_KEY = "nooly-ticket-views";
const BUILTIN_STORAGE_KEY = "nooly-ticket-view-builtins";
const VIEWS_OPEN_KEY = "nooly-views-section-open";
const MAX_SAVED_VIEWS = 24;

const BUILTIN_IDS = ["open", "snoozed", "closed"] as const;
type BuiltinId = (typeof BUILTIN_IDS)[number];

type BuiltinOverride = {
	label: string;
	icon: TicketViewIcon;
	filter: TicketViewFilter;
	count: number;
};

type BuiltinState = {
	hidden: BuiltinId[];
	overrides: Partial<Record<BuiltinId, BuiltinOverride>>;
};

type EditorState =
	| { mode: "create" }
	| {
			mode: "edit";
			id: string;
			builtin: boolean;
			name: string;
			filter: TicketViewFilter;
	  };

type ViewSave = SavedTicketView & { builtin: boolean };

const EMPTY_BUILTIN_STATE: BuiltinState = { hidden: [], overrides: {} };

const BUILTIN_VIEWS: {
	id: BuiltinId;
	label: string;
	href: string;
	icon: TicketViewIcon;
	filter: TicketViewFilter;
}[] = [
	{
		id: "open",
		label: "Open tickets",
		href: "/main?view=open",
		icon: "open",
		filter: {
			assigned_to: "unassigned",
			priority: "any",
			status: "open",
			category: "any",
		},
	},
	{
		id: "snoozed",
		label: "Snoozed",
		href: "/main?view=snoozed",
		icon: "snoozed",
		filter: {
			assigned_to: "any",
			priority: "any",
			status: "snoozed",
			category: "any",
		},
	},
	{
		id: "closed",
		label: "Closed tickets",
		href: "/main?view=closed",
		icon: "closed",
		filter: {
			assigned_to: "any",
			priority: "any",
			status: "closed",
			category: "any",
		},
	},
];

export type BuiltinViewCounts = {
	open: number;
	snoozed: number;
	closed: number;
	orderUpdates?: number;
};

type SidebarViewsProps = {
	collapsed: boolean;
	activeView?: string | null;
	activeSavedViewId?: string | null;
	counts: BuiltinViewCounts;
	assignees: TicketAssignee[];
	onNavigate?: () => void;
};

function isBuiltinId(value: string): value is BuiltinId {
	return (BUILTIN_IDS as readonly string[]).includes(value);
}

function isViewIcon(value: unknown): value is TicketViewIcon {
	return typeof value === "string" && (VIEW_ICONS as readonly string[]).includes(value);
}

function readStoredViews(): SavedTicketView[] {
	try {
		const raw = localStorage.getItem(VIEWS_STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw) as unknown;
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(isSavedTicketView).slice(0, MAX_SAVED_VIEWS);
	} catch {
		return [];
	}
}

function writeStoredViews(views: SavedTicketView[]) {
	try {
		localStorage.setItem(VIEWS_STORAGE_KEY, JSON.stringify(views));
	} catch {
		// Ignore storage access errors (private browsing, etc).
	}
}

function readBuiltinState(): BuiltinState {
	try {
		const raw = localStorage.getItem(BUILTIN_STORAGE_KEY);
		if (!raw) return EMPTY_BUILTIN_STATE;
		const parsed = JSON.parse(raw) as {
			hidden?: unknown;
			overrides?: unknown;
		};
		const hidden = Array.isArray(parsed.hidden)
			? parsed.hidden.filter(
					(id): id is BuiltinId => typeof id === "string" && isBuiltinId(id),
				)
			: [];
		const overrides: BuiltinState["overrides"] = {};
		if (parsed.overrides && typeof parsed.overrides === "object") {
			for (const id of BUILTIN_IDS) {
				const value = (parsed.overrides as Record<string, unknown>)[id];
				if (!value || typeof value !== "object") continue;
				const record = value as Partial<BuiltinOverride>;
				if (typeof record.label !== "string" || !record.label.trim()) continue;
				if (!isTicketViewFilter(record.filter)) continue;
				overrides[id] = {
					label: record.label.trim().slice(0, 48),
					icon: isViewIcon(record.icon) ? record.icon : iconForFilter(record.filter),
					filter: record.filter,
					count:
						typeof record.count === "number" && Number.isFinite(record.count)
							? record.count
							: 0,
				};
			}
		}
		return { hidden, overrides };
	} catch {
		return EMPTY_BUILTIN_STATE;
	}
}

function writeBuiltinState(state: BuiltinState) {
	try {
		localStorage.setItem(BUILTIN_STORAGE_KEY, JSON.stringify(state));
	} catch {
		// Ignore storage access errors (private browsing, etc).
	}
}

function describeFilter(
	filter: TicketViewFilter,
	assignees: TicketAssignee[],
): string {
	const parts: string[] = [];
	if (filter.assigned_to === "me") parts.push("Mine");
	else if (filter.assigned_to === "unassigned") parts.push("Unassigned");
	else if (filter.assigned_to !== "any") {
		const assignee = assignees.find((user) => user.id === filter.assigned_to);
		parts.push(assignee ? formatAssigneeName(assignee) : "Assigned");
	}
	if (filter.priority !== "any") parts.push(PRIORITY_LABELS[filter.priority]);
	if (filter.status !== "any") parts.push(STATUS_LABELS[filter.status]);
	if (filter.category !== "any") parts.push(CATEGORY_LABELS[filter.category]);
	return parts.join(" · ") || "All tickets";
}

export function SidebarViews({
	collapsed,
	activeView = null,
	activeSavedViewId = null,
	counts,
	assignees,
	onNavigate,
}: SidebarViewsProps) {
	const router = useRouter();
	const [expanded, setExpanded] = useState(true);
	const [customViews, setCustomViews] = useState<SavedTicketView[]>([]);
	const [builtinState, setBuiltinState] = useState<BuiltinState>(EMPTY_BUILTIN_STATE);
	const [editor, setEditor] = useState<EditorState | null>(null);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		const stored = readStoredViews();
		const storedBuiltins = readBuiltinState();
		setCustomViews(stored);
		setBuiltinState(storedBuiltins);
		try {
			if (localStorage.getItem(VIEWS_OPEN_KEY) === "false") setExpanded(false);
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
		setReady(true);

		let cancelled = false;
		void (async () => {
			const nextCustom = await Promise.all(
				stored.map(async (view) => {
					try {
						const count = await countTicketsForView(view.filter);
						return { ...view, count };
					} catch {
						return view;
					}
				}),
			);
			const overrideEntries = await Promise.all(
				(Object.entries(storedBuiltins.overrides) as [BuiltinId, BuiltinOverride][]).map(
					async ([id, override]) => {
						try {
							const count = await countTicketsForView(override.filter);
							return [id, { ...override, count }] as const;
						} catch {
							return [id, override] as const;
						}
					},
				),
			);
			if (cancelled) return;
			setCustomViews(nextCustom);
			writeStoredViews(nextCustom);
			if (overrideEntries.length > 0) {
				const nextBuiltins: BuiltinState = {
					...storedBuiltins,
					overrides: Object.fromEntries(overrideEntries),
				};
				setBuiltinState(nextBuiltins);
				writeBuiltinState(nextBuiltins);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	function toggleExpanded() {
		setExpanded((prev) => {
			const next = !prev;
			try {
				localStorage.setItem(VIEWS_OPEN_KEY, String(next));
			} catch {
				// Ignore storage access errors (private browsing, etc).
			}
			return next;
		});
	}

	function saveView(view: ViewSave) {
		if (view.builtin && isBuiltinId(view.id)) {
			setBuiltinState((prev) => {
				const next: BuiltinState = {
					...prev,
					overrides: {
						...prev.overrides,
						[view.id]: {
							label: view.label,
							icon: view.icon,
							filter: view.filter,
							count: view.count,
						},
					},
				};
				writeBuiltinState(next);
				return next;
			});
		} else {
			const saved: SavedTicketView = {
				id: view.id,
				label: view.label,
				icon: view.icon,
				count: view.count,
				filter: view.filter,
			};
			setCustomViews((prev) => {
				const exists = prev.some((item) => item.id === saved.id);
				const next = exists
					? prev.map((item) => (item.id === saved.id ? saved : item))
					: [...prev, saved].slice(0, MAX_SAVED_VIEWS);
				writeStoredViews(next);
				return next;
			});
		}
		setExpanded(true);
		try {
			localStorage.setItem(VIEWS_OPEN_KEY, "true");
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
		setEditor(null);
		onNavigate?.();
		router.push(hrefForSavedView(view));
	}

	function deleteView(view: { id: string; builtin: boolean }) {
		if (view.builtin && isBuiltinId(view.id)) {
			const id = view.id;
			setBuiltinState((prev) => {
				const overrides = { ...prev.overrides };
				delete overrides[id];
				const next: BuiltinState = {
					hidden: prev.hidden.includes(id) ? prev.hidden : [...prev.hidden, id],
					overrides,
				};
				writeBuiltinState(next);
				return next;
			});
		} else {
			setCustomViews((prev) => {
				const next = prev.filter((item) => item.id !== view.id);
				writeStoredViews(next);
				return next;
			});
		}
		const viewing =
			activeSavedViewId === view.id || (!activeSavedViewId && activeView === view.id);
		if (viewing) {
			onNavigate?.();
			router.push("/main?view=open");
		}
	}

	const builtins = BUILTIN_VIEWS.filter((item) => !builtinState.hidden.includes(item.id)).map(
		(item) => {
			const override = builtinState.overrides[item.id];
			if (!override) {
				const count = counts[item.id];
				return {
					...item,
					count,
					showCount: true,
					active: !activeSavedViewId && activeView === item.id,
				};
			}
			return {
				id: item.id,
				label: override.label,
				href: hrefForSavedView({
					id: item.id,
					label: override.label,
					filter: override.filter,
				}),
				icon: override.icon,
				filter: override.filter,
				count: override.count,
				showCount: true,
				active: activeSavedViewId === item.id,
			};
		},
	);

	return (
		<div className={collapsed ? (customViews.length > 0 ? "mt-1" : "") : "mt-3"}>
			{collapsed ? (
				customViews.length > 0 ? (
					<div className="flex flex-col gap-0.5">
						{customViews.map((view) => (
							<ViewLink
								key={view.id}
								href={hrefForSavedView(view)}
								label={view.label}
								icon={view.icon}
								count={view.count}
								showCount
								active={view.id === activeSavedViewId}
								collapsed
								onNavigate={onNavigate}
							/>
						))}
					</div>
				) : null
			) : (
				<div className="group/views">
					<div className="flex items-center gap-0.5 rounded-md pr-1 transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05]">
						<button
							type="button"
							onClick={toggleExpanded}
							aria-expanded={expanded}
							aria-controls="sidebar-views-list"
							className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-1.5 py-[5px] text-left">
							<CaretIcon expanded={expanded} className="h-3 w-3 text-zinc-400" />
							<span className="truncate text-[13px] font-semibold text-zinc-500 transition-colors group-hover/views:text-zinc-700 dark:group-hover/views:text-zinc-300">
								Views
							</span>
						</button>
						<button
							type="button"
							aria-label="Create view"
							title="Create view"
							onClick={() => setEditor({ mode: "create" })}
							className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] bg-black/[0.04] text-zinc-500 opacity-80 transition-colors hover:bg-black/[0.08] hover:text-zinc-800 group-hover/views:bg-black/[0.06] group-hover/views:text-zinc-700 group-hover/views:opacity-100 focus-visible:opacity-100 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] dark:group-hover/views:bg-white/[0.1] dark:group-hover/views:text-zinc-200">
							<PlusIcon className="h-3 w-3" />
						</button>
					</div>
					<div
						className={`grid transition-[grid-template-rows] duration-200 ease-out ${
							expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
						}`}>
						<div className="overflow-hidden">
							<div
								id="sidebar-views-list"
								role="group"
								aria-label="Views"
								inert={expanded ? undefined : true}
								className="flex flex-col gap-px py-0.5">
								{builtins.map((view) => (
									<ViewLink
										key={view.id}
										href={view.href}
										label={view.label}
										icon={view.icon}
										count={view.count}
										showCount={view.showCount}
										active={view.active}
										onNavigate={onNavigate}
										onEdit={() =>
											setEditor({
												mode: "edit",
												id: view.id,
												builtin: true,
												name: view.label,
												filter: view.filter,
											})
										}
										onDelete={() => deleteView({ id: view.id, builtin: true })}
									/>
								))}
								{ready &&
									customViews.map((view) => (
										<ViewLink
											key={view.id}
											href={hrefForSavedView(view)}
											label={view.label}
											icon={view.icon}
											count={view.count}
											showCount
											active={view.id === activeSavedViewId}
											onNavigate={onNavigate}
											onEdit={() =>
												setEditor({
													mode: "edit",
													id: view.id,
													builtin: false,
													name: view.label,
													filter: view.filter,
												})
											}
											onDelete={() => deleteView({ id: view.id, builtin: false })}
										/>
									))}
							</div>
						</div>
					</div>
				</div>
			)}
			<CreateViewModal
				open={editor !== null}
				editor={editor}
				assignees={assignees}
				atLimit={editor?.mode !== "edit" && customViews.length >= MAX_SAVED_VIEWS}
				onClose={() => setEditor(null)}
				onSave={saveView}
			/>
		</div>
	);
}

function ViewLink({
	href,
	label,
	icon,
	count,
	showCount,
	active,
	collapsed = false,
	onNavigate,
	onEdit,
	onDelete,
}: {
	href: string;
	label: string;
	icon: TicketViewIcon;
	count: number;
	showCount: boolean;
	active: boolean;
	collapsed?: boolean;
	onNavigate?: () => void;
	onEdit?: () => void;
	onDelete?: () => void;
}) {
	const badge = showCount ? (count > 999 ? "999+" : String(count)) : null;
	const showMenu = !collapsed && onEdit && onDelete;

	const content = (
		<>
			<span className="relative shrink-0 text-zinc-500">
				<ViewGlyph icon={icon} className="h-4 w-4" />
				{collapsed && badge && (
					<span
						aria-hidden
						className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-zinc-200 px-1 text-[9px] font-bold leading-none text-zinc-700">
						{badge}
					</span>
				)}
			</span>
			{!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
		</>
	);

	if (!showMenu) {
		return (
			<Link
				href={href}
				onClick={onNavigate}
				title={collapsed ? (badge ? `${label} (${badge})` : label) : label}
				aria-current={active ? "page" : undefined}
				aria-label={badge ? `${label}, ${badge}` : undefined}
				className={`flex items-center rounded-md text-[13px] font-medium transition-colors ${
					collapsed
						? "relative justify-center px-0 py-2"
						: "gap-2 py-[5px] pl-[22px] pr-2"
				} ${
					active
						? "bg-surface text-foreground"
						: "text-foreground/90 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
				}`}>
				{content}
				{!collapsed && badge && <CountPill value={badge} />}
			</Link>
		);
	}

	return (
		<div
			className={`group/row relative flex items-center rounded-md text-[13px] font-medium transition-colors ${
				active
					? "bg-surface text-foreground"
					: "text-foreground/90 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
			}`}>
			<Link
				href={href}
				onClick={onNavigate}
				title={label}
				aria-current={active ? "page" : undefined}
				aria-label={badge ? `${label}, ${badge}` : undefined}
				className="flex min-w-0 flex-1 items-center gap-2 py-[5px] pl-[22px]">
				{content}
			</Link>
			<span className="flex shrink-0 items-center gap-0.5 pr-2">
				<ViewRowMenu label={label} onEdit={onEdit} onDelete={onDelete} />
				{badge && (
					<Link
						href={href}
						onClick={onNavigate}
						tabIndex={-1}
						aria-hidden
						className="flex">
						<CountPill value={badge} />
					</Link>
				)}
			</span>
		</div>
	);
}

function ViewRowMenu({
	label,
	onEdit,
	onDelete,
}: {
	label: string;
	onEdit: () => void;
	onDelete: () => void;
}) {
	const buttonRef = useRef<HTMLButtonElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const [position, setPosition] = useState({ top: 0, left: 0 });

	function setMenuOpen(next: boolean) {
		setOpen(next);
	}

	function toggle(event: MouseEvent<HTMLButtonElement>) {
		event.preventDefault();
		event.stopPropagation();
		if (open) {
			setMenuOpen(false);
			return;
		}
		const rect = buttonRef.current?.getBoundingClientRect();
		if (!rect) return;
		const menuWidth = 144;
		const menuHeight = 76;
		const left = Math.max(
			8,
			Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8),
		);
		const below = rect.bottom + 4;
		const top =
			below + menuHeight > window.innerHeight
				? Math.max(8, rect.top - menuHeight - 4)
				: below;
		setPosition({ top, left });
		setMenuOpen(true);
	}

	useEffect(() => {
		if (!open) return;
		function close() {
			setOpen(false);
		}
		function onPointer(event: PointerEvent) {
			const target = event.target as Node;
			if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
			close();
		}
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape") close();
		}
		document.addEventListener("pointerdown", onPointer);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onPointer);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);

	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				aria-label={`${label} actions`}
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={toggle}
				className={`flex h-5 min-w-0 shrink-0 items-center justify-center overflow-hidden rounded text-zinc-500 hover:bg-black/10 hover:text-foreground dark:hover:bg-white/10 ${
					open
						? "pointer-events-auto !w-5 !opacity-100"
						: "pointer-events-none w-0 opacity-0 group-hover/row:pointer-events-auto group-hover/row:!w-5 group-hover/row:!opacity-100 focus-visible:pointer-events-auto focus-visible:!w-5 focus-visible:!opacity-100"
				}`}>
				<EllipsisIcon className="h-3.5 w-3.5" />
			</button>
			{open &&
				createPortal(
					<div
						ref={menuRef}
						role="menu"
						style={{ position: "fixed", top: position.top, left: position.left }}
						className="z-[60] w-36 overflow-hidden rounded-lg border border-zinc-200 bg-surface py-1 shadow-lg dark:border-zinc-700">
						<button
							type="button"
							role="menuitem"
							onClick={() => {
								setMenuOpen(false);
								onEdit();
							}}
							className="flex w-full px-3 py-1.5 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.06]">
							Edit
						</button>
						<button
							type="button"
							role="menuitem"
							onClick={() => {
								setMenuOpen(false);
								onDelete();
							}}
							className="flex w-full px-3 py-1.5 text-left text-[13px] font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40">
							Delete
						</button>
					</div>,
					document.body,
				)}
		</>
	);
}

function CountPill({ value }: { value: string }) {
	return (
		<span
			aria-hidden
			className="ml-auto inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-zinc-200/90 px-1.5 text-[11px] font-semibold tabular-nums leading-none text-zinc-600 dark:bg-zinc-700/80 dark:text-zinc-200">
			{value}
		</span>
	);
}

function CreateViewModal({
	open,
	editor,
	assignees,
	atLimit,
	onClose,
	onSave,
}: {
	open: boolean;
	editor: EditorState | null;
	assignees: TicketAssignee[];
	atLimit: boolean;
	onClose: () => void;
	onSave: (view: ViewSave) => void;
}) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	const editorRef = useRef(editor);
	editorRef.current = editor;
	const nameId = useId();
	const [mounted, setMounted] = useState(false);
	const [name, setName] = useState("");
	const [filter, setFilter] = useState<TicketViewFilter>(EMPTY_TICKET_VIEW_FILTER);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);
	const editing = editor?.mode === "edit";
	const preview = describeFilter(filter, assignees);

	useEffect(() => {
		setMounted(true);
	}, []);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		if (open && !dialog.open) {
			const current = editorRef.current;
			// Defer flushSync — React forbids it during effect/lifecycle commit.
			queueMicrotask(() => {
				if (!dialogRef.current || dialogRef.current.open) return;
				flushSync(() => {
					if (current?.mode === "edit") {
						setName(current.name);
						setFilter(current.filter);
					} else {
						setName("");
						setFilter(EMPTY_TICKET_VIEW_FILTER);
					}
					setError(null);
					setPending(false);
				});
				dialogRef.current.showModal();
			});
		} else if (!open && dialog.open) {
			dialog.close();
		}
	}, [open, mounted]);

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (pending) return;
		const current = editorRef.current;
		const isEdit = current?.mode === "edit";
		if (!isEdit && atLimit) {
			setError(`You can save up to ${MAX_SAVED_VIEWS} views.`);
			return;
		}
		const label = sanitizeViewName(name) ?? sanitizeViewName(preview) ?? "All tickets";
		setPending(true);
		setError(null);
		try {
			const count = await countTicketsForView(filter);
			onSave({
				id: isEdit ? current.id : crypto.randomUUID(),
				builtin: isEdit ? current.builtin : false,
				label,
				icon: iconForFilter(filter),
				count,
				filter,
			});
		} catch {
			setError("Couldn't count matching tickets. Try again.");
			setPending(false);
		}
	}

	if (!mounted) return null;

	return createPortal(
		<dialog
			ref={dialogRef}
			onClose={onClose}
			onClick={(event) => {
				if (event.target === event.currentTarget) event.currentTarget.close();
			}}
			style={{
				position: "fixed",
				top: "50%",
				right: "auto",
				bottom: "auto",
				left: "50%",
				transform: "translate(-50%, -50%)",
				margin: 0,
				height: "fit-content",
			}}
			className="z-50 max-h-[calc(100vh-2rem)] w-[min(420px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-zinc-200 bg-surface p-0 text-foreground shadow-2xl backdrop:bg-zinc-950/40">,
			<form onSubmit={handleSubmit}>
				<div className="flex items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4">
					<div>
						<h2 className="text-[15px] font-semibold tracking-tight text-foreground">
							{editing ? "Edit Ticket View" : "Create New Ticket View"}
						</h2>
						<p className="mt-1 text-[13px] leading-5 text-zinc-500">
							Choose which tickets this view should include.
						</p>
					</div>
					<button
						type="button"
						aria-label="Close"
						onClick={() => dialogRef.current?.close()}
						className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-foreground">
						<CloseIcon className="h-3.5 w-3.5" />
					</button>
				</div>
				<div className="space-y-3 px-5 py-4">
					<label className="block" htmlFor={nameId}>
						<span className="mb-1.5 block text-[12px] font-medium text-zinc-500">
							View name
						</span>
						<input
							id={nameId}
							value={name}
							onChange={(event) => setName(event.target.value)}
							placeholder={preview}
							maxLength={48}
							autoFocus
							className="w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-[13px] text-foreground outline-none transition-colors placeholder:text-zinc-400 focus:border-zinc-400"
						/>
					</label>
					<FilterSelect
						label="assigned_to"
						value={filter.assigned_to}
						onChange={(assigned_to) =>
							setFilter((prev) => ({ ...prev, assigned_to }))
						}>
						<option value="any">Any</option>
						<option value="me">Me</option>
						<option value="unassigned">Unassigned</option>
						{assignees.map((user) => (
							<option key={user.id} value={user.id}>
								{formatAssigneeName(user)}
							</option>
						))}
					</FilterSelect>
					<FilterSelect
						label="priority"
						value={filter.priority}
						onChange={(priority) =>
							setFilter((prev) => ({
								...prev,
								priority: priority as ViewPriority,
							}))
						}>
						{VIEW_PRIORITIES.map((priority) => (
							<option key={priority} value={priority}>
								{priority === "any" ? "Any" : PRIORITY_LABELS[priority]}
							</option>
						))}
					</FilterSelect>
					<FilterSelect
						label="status"
						value={filter.status}
						onChange={(status) =>
							setFilter((prev) => ({
								...prev,
								status: status as ViewStatus,
							}))
						}>
						{VIEW_STATUSES.map((status) => (
							<option key={status} value={status}>
								{status === "any" ? "Any" : STATUS_LABELS[status]}
							</option>
						))}
					</FilterSelect>
					<FilterSelect
						label="category"
						value={filter.category}
						onChange={(category) =>
							setFilter((prev) => ({
								...prev,
								category: category as ViewCategory,
							}))
						}>
						{VIEW_CATEGORIES.map((category) => (
							<option key={category} value={category}>
								{category === "any" ? "Any" : CATEGORY_LABELS[category]}
							</option>
						))}
					</FilterSelect>
					<p className="rounded-lg bg-surface-muted px-3 py-2 text-[12px] text-zinc-500">
						<span className="font-medium text-zinc-600">Matches </span>
						{preview}
					</p>
					{error && (
						<p role="alert" className="text-[12px] text-red-600">
							{error}
						</p>
					)}
				</div>
				<div className="flex items-center justify-end gap-2 border-t border-zinc-100 px-5 py-3">
					<button
						type="button"
						onClick={() => dialogRef.current?.close()}
						className="rounded-lg px-3 py-1.5 text-[13px] font-medium text-zinc-600 transition-colors hover:bg-zinc-100">
						Cancel
					</button>
					<button
						type="submit"
						disabled={pending || (!editing && atLimit)}
						className="rounded-lg bg-accent px-3 py-1.5 text-[13px] font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60">
						{pending ? "Saving…" : editing ? "Save changes" : "Save view"}
					</button>
				</div>
			</form>
		</dialog>,
		document.body,
	);
}

function FilterSelect({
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
			<span className="mb-1.5 block font-mono text-[11px] font-medium tracking-tight text-zinc-500">
				{label}
			</span>
			<span className="relative block">
				<select
					id={id}
					value={value}
					onChange={(event) => onChange(event.target.value)}
					className="w-full appearance-none rounded-lg border border-zinc-200 bg-surface py-2 pl-3 pr-8 text-[13px] text-foreground outline-none transition-colors focus:border-zinc-400">
					{children}
				</select>
				<ChevronDownIcon className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
			</span>
		</label>
	);
}

function CaretIcon({
	expanded,
	className,
}: {
	expanded: boolean;
	className?: string;
}) {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			aria-hidden
			className={`${className ?? ""} origin-center transition-transform duration-200 ease-out ${
				expanded ? "rotate-0" : "-rotate-90"
			}`}>
			<path
				d="M3.5 6L8 10.5L12.5 6"
				stroke="currentColor"
				strokeWidth="1.6"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

function EllipsisIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden className={className}>
			<circle cx="8" cy="3.25" r="1.15" />
			<circle cx="8" cy="8" r="1.15" />
			<circle cx="8" cy="12.75" r="1.15" />
		</svg>
	);
}

function PlusIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
			<path
				d="M8 3.25V12.75M3.25 8H12.75"
				stroke="currentColor"
				strokeWidth="1.6"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function ViewGlyph({
	icon,
	className,
}: {
	icon: TicketViewIcon;
	className?: string;
}) {
	if (icon === "open") {
		return (
			<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
				<path
					d="M2 8.5H5.2L6 10H10L10.8 8.5H14"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<rect
					x="2"
					y="3.5"
					width="12"
					height="9"
					rx="1.4"
					stroke="currentColor"
					strokeWidth="1.4"
				/>
			</svg>
		);
	}
	if (icon === "snoozed") {
		return (
			<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
				<path
					d="M13 10.5A5.5 5.5 0 0 1 6.5 4 5.5 5.5 0 1 0 13 10.5Z"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinejoin="round"
				/>
			</svg>
		);
	}
	if (icon === "closed") {
		return (
			<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
				<path
					d="M3.5 8.5L6.5 11.5L12.5 4.5"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
		);
	}
	if (icon === "spam") {
		return (
			<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
				<path
					d="M8 2.5L14.5 13.5H1.5L8 2.5Z"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinejoin="round"
				/>
				<path
					d="M8 6.5V9.5"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinecap="round"
				/>
				<circle cx="8" cy="11.5" r="0.75" fill="currentColor" />
			</svg>
		);
	}
	if (icon === "trash") {
		return (
			<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
				<path
					d="M3.5 5.5H12.5M6 5.5V4.2H10V5.5M6.5 7.5V11M9.5 7.5V11"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M4.5 5.5L5.2 12.2H10.8L11.5 5.5"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinejoin="round"
				/>
			</svg>
		);
	}
	if (icon === "priority") {
		return (
			<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
				<path
					d="M4 13.5V3.5M4 3.5H11.5L9.8 6.2L11.5 8.9H4"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
		);
	}
	if (icon === "assignee") {
		return (
			<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
				<circle cx="8" cy="5.5" r="2.25" stroke="currentColor" strokeWidth="1.4" />
				<path
					d="M3.5 13.2C3.8 10.9 5.5 9.5 8 9.5S12.2 10.9 12.5 13.2"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinecap="round"
				/>
			</svg>
		);
	}
	if (icon === "category") {
		return (
			<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
				<path
					d="M3.2 8.4 8 3.6h4.4V8L7.6 12.8 3.2 8.4Z"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinejoin="round"
				/>
				<circle cx="10.4" cy="5.6" r="0.7" fill="currentColor" />
			</svg>
		);
	}
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
			<path
				d="M3.5 4.5H12.5M3.5 8H12.5M3.5 11.5H9"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}
