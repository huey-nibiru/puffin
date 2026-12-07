"use client";

import { ChartColumn, Workflow } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
	Suspense,
	useEffect,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent as ReactKeyboardEvent,
	type PointerEvent as ReactPointerEvent,
	type ReactNode,
} from "react";
import { CloseIcon, MenuIcon, SearchIcon } from "../_shared/icons";
import type { QueueView, TicketAssignee } from "../_shared/queue-types";
import { CATEGORY_LABELS, VIEW_CATEGORIES } from "../queue/ticket-view-filters";
import { SidebarViews, type BuiltinViewCounts } from "./sidebar-views";
import { ThemeToggle } from "./theme-toggle";
import { switchWorkspace } from "./switch-workspace";
import {
	INTEGRATIONS,
	type IntegrationGroup,
} from "@/app/integrations/catalog";

export function MobileMenuButton({ className }: { className?: string }) {
	return (
		<button
			type="button"
			aria-label="Open menu"
			onClick={() => window.dispatchEvent(new Event("puffin:open-sidebar"))}
			className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-foreground transition-colors hover:bg-zinc-100 lg:hidden ${className ?? ""}`}>
			<MenuIcon className="h-4 w-4" />
		</button>
	);
}

const SIDEBAR_COLLAPSED_KEY = "puffin-sidebar-collapsed";
const SIDEBAR_WIDTH_KEY = "puffin-sidebar-width";
const STORE_OPEN_KEY = "puffin-store-open";
const APPS_OPEN_KEY = "puffin-integration-apps-open";
const CHANNELS_OPEN_KEY = "puffin-sales-channels-open";
const ORDER_UPDATES_OPEN_KEY = "puffin-order-updates-open";

/** Narrowest width that still shows the channel list. */
const SIDEBAR_MIN_WIDTH = 200;
/** Widest the sidebar can be dragged. */
const SIDEBAR_MAX_WIDTH = 360;
const SIDEBAR_DEFAULT_WIDTH = 248;

type RailSection = "home" | "integrations" | "store" | "more";

function railSectionFor(view: SidebarView | null): RailSection {
	if (view === "integrations") return "integrations";
	if (view === "customers" || view === "products" || view === "create-order") {
		return "store";
	}
	if (view === "settings" || view === "docs" || view === "briefing")
		return "more";
	return "home";
}

function clampSidebarWidth(value: number) {
	return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, value));
}

function readStoredSidebarWidth() {
	try {
		const raw = localStorage.getItem(SIDEBAR_WIDTH_KEY);
		if (raw == null) return SIDEBAR_DEFAULT_WIDTH;
		const stored = Number(raw);
		if (Number.isFinite(stored)) return clampSidebarWidth(stored);
	} catch {
		// Ignore storage access errors (private browsing, etc).
	}
	return SIDEBAR_DEFAULT_WIDTH;
}

export type SidebarView =
	| QueueView
	| "settings"
	| "create-order"
	| "docs"
	| "briefing"
	| "metrics"
	| "customers"
	| "products"
	| "email"
	| "integrations";

type NavItem = {
	label: string;
	href: string;
	icon: (props: { className?: string }) => React.ReactNode;
	view?: SidebarView;
	badge?: number;
};

function SettingsIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.4" />
			<path
				d="M8 2.5V3.7M8 12.3V13.5M13.5 8H12.3M3.7 8H2.5M11.7 4.3L10.9 5.1M5.1 10.9L4.3 11.7M11.7 11.7L10.9 10.9M5.1 5.1L4.3 4.3"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function PlugIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
			<path
				d="M6 1.75V4.25M10 1.75V4.25"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
			<path
				d="M3.75 4.25h8.5v3.1a4.25 4.25 0 0 1-8.5 0v-3.1Z"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
			<path
				d="M8 11.6v2.65"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function CreateOrderIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<rect
				x="3"
				y="2.5"
				width="10"
				height="11"
				rx="1.4"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<path
				d="M6 8H10"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
			<path
				d="M8 6V10"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function CustomersIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<circle cx="6" cy="5.5" r="2" stroke="currentColor" strokeWidth="1.4" />
			<path
				d="M2.5 12.5C2.8 10.6 4.2 9.5 6 9.5S9.2 10.6 9.5 12.5"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
			<circle cx="11" cy="6" r="1.6" stroke="currentColor" strokeWidth="1.4" />
			<path
				d="M10.6 9.6C12.1 9.8 13.2 10.8 13.5 12.5"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function ProductsIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<rect
				x="2.5"
				y="3.5"
				width="11"
				height="9"
				rx="1.4"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<path d="M2.5 6.5H13.5" stroke="currentColor" strokeWidth="1.4" />
			<path
				d="M5.5 9H8"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function BriefingIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M3 3.5H13M3 6.5H10.5M3 9.5H13M3 12.5H8"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function DocsIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M4 2.5H11.5C12.0523 2.5 12.5 2.94772 12.5 3.5V12.5C12.5 13.0523 12.0523 13.5 11.5 13.5H4.5C3.94772 13.5 3.5 13.0523 3.5 12.5V3.5"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
			<path
				d="M6 5.5H10.5M6 8H10.5M6 10.5H9"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function HomeIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M2.5 7.2L8 2.8L13.5 7.2V13H10V9.5H6V13H2.5V7.2Z"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

function CollapseIcon({
	className,
	collapsed,
}: {
	className?: string;
	collapsed: boolean;
}) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d={collapsed ? "M6 4L10 8L6 12" : "M10 4L6 8L10 12"}
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

const STORE_ITEMS: NavItem[] = [
	{
		label: "Customers",
		href: "/customers",
		icon: CustomersIcon,
		view: "customers",
	},
	{
		label: "Products",
		href: "/products",
		icon: ProductsIcon,
		view: "products",
	},
];

function integrationNavItems(group: IntegrationGroup): NavItem[] {
	return INTEGRATIONS.filter((item) => item.group === group).map((item) => ({
		label: item.name,
		href: `/integrations?app=${item.id}`,
		icon: PlugIcon,
	}));
}

const INTEGRATION_APP_ITEMS = integrationNavItems("Applications");
const SALES_CHANNEL_ITEMS = integrationNavItems("Sales channels");

const ORDER_UPDATES_VIEW = "order-updates" as const;

const BOTTOM_NAV_ITEMS: NavItem[] = [
	{
		label: "Create order",
		href: "/create-order",
		icon: CreateOrderIcon,
		view: "create-order",
	},
	{
		label: "What's going on",
		href: "/briefing",
		icon: BriefingIcon,
		view: "briefing",
	},
	{ label: "Documentation", href: "/docs", icon: DocsIcon, view: "docs" },
	{
		label: "Settings",
		href: "/settings",
		icon: SettingsIcon,
		view: "settings",
	},
];

const STORE_VIEWS = new Set(
	STORE_ITEMS.map((item) => item.view).filter((view): view is SidebarView =>
		Boolean(view),
	),
);

type SidebarProps = {
	activeView?: SidebarView | null;
	activeSavedViewId?: string | null;
	openTicketCount?: number;
	viewCounts?: BuiltinViewCounts;
	assignees?: TicketAssignee[];
	assigneeCounts?: Record<string, number>;
	workspaces?: { id: string; name: string }[];
	activeWorkspaceId?: string | null;
	activeBoard?: "comments" | null;
	account?: { name: string; role: string } | null;
};

function TicketSearchFallback({ collapsed }: { collapsed: boolean }) {
	if (collapsed) return <div className="h-9" />;
	return (
		<div className="mb-1.5 h-8 rounded-lg border border-zinc-200 bg-surface" />
	);
}

function TicketSearch({
	collapsed,
	onExpand,
	onNavigate,
	requestFocus = false,
	onFocusHandled,
}: {
	collapsed: boolean;
	onExpand: () => void;
	onNavigate?: () => void;
	requestFocus?: boolean;
	onFocusHandled?: () => void;
}) {
	const router = useRouter();
	const searchParams = useSearchParams();
	const query = searchParams.get("q") ?? "";
	const [value, setValue] = useState(query);
	const [focusOnExpand, setFocusOnExpand] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);
	const valueRef = useRef(query);
	const searchTimer = useRef<number | null>(null);

	useEffect(() => {
		if (document.activeElement === inputRef.current) return;
		valueRef.current = query;
		setValue(query);
	}, [query]);

	useEffect(() => {
		if (!collapsed && (focusOnExpand || requestFocus)) {
			inputRef.current?.focus();
			setFocusOnExpand(false);
			onFocusHandled?.();
		}
	}, [collapsed, focusOnExpand, requestFocus, onFocusHandled]);

	useEffect(() => {
		return () => {
			if (searchTimer.current) window.clearTimeout(searchTimer.current);
		};
	}, []);

	function goToSearch(next: string, options?: { close?: boolean }) {
		if (options?.close) onNavigate?.();
		if (!next) {
			if (query) router.replace("/main");
			return;
		}
		if (next === query) return;
		const params = new URLSearchParams();
		params.set("q", next);
		router.replace(`/main?${params.toString()}`);
	}

	function scheduleSearch(next: string) {
		if (searchTimer.current) window.clearTimeout(searchTimer.current);
		searchTimer.current = window.setTimeout(() => {
			searchTimer.current = null;
			goToSearch(next.trim());
		}, 200);
	}

	if (collapsed) {
		return (
			<button
				type="button"
				title={
					query
						? `Search tickets and mail (${query})`
						: "Search tickets and mail"
				}
				aria-label={
					query
						? `Search tickets and mail, ${query}`
						: "Search tickets and mail"
				}
				onClick={() => {
					onExpand();
					setFocusOnExpand(true);
				}}
				className={`flex w-full items-center justify-center rounded-lg py-2 transition-colors ${
					query
						? "bg-surface text-foreground"
						: "text-foreground hover:bg-surface/60"
				}`}>
				<SearchIcon className="h-4 w-4" />
			</button>
		);
	}

	return (
		<form
			className="mb-1.5"
			onSubmit={(event) => {
				event.preventDefault();
				if (searchTimer.current) window.clearTimeout(searchTimer.current);
				goToSearch(value.trim(), { close: true });
			}}>
			<label className="relative block">
				<span className="sr-only">
					Search tickets and emails by any text they contain
				</span>
				<SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
				<input
					ref={inputRef}
					type="search"
					value={value}
					onChange={(event) => {
						const next = event.target.value;
						valueRef.current = next;
						setValue(next);
						scheduleSearch(next);
					}}
					placeholder="Search tickets and mail"
					autoComplete="off"
					spellCheck={false}
					enterKeyHint="search"
					title="Search by any text in a ticket or email"
					className={`w-full rounded-md border border-zinc-200 bg-surface py-1.5 pl-8 text-[13px] text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400 [&::-webkit-search-cancel-button]:hidden ${
						value ? "pr-7" : "pr-2.5"
					}`}
				/>
				{value ? (
					<button
						type="button"
						aria-label="Clear ticket search"
						onClick={() => {
							if (searchTimer.current) window.clearTimeout(searchTimer.current);
							valueRef.current = "";
							setValue("");
							goToSearch("");
						}}
						className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-zinc-400 hover:text-foreground">
						<CloseIcon className="h-3 w-3" />
					</button>
				) : null}
			</label>
		</form>
	);
}

export function SidebarClient({
	activeView = "open",
	activeSavedViewId = null,
	openTicketCount = 0,
	viewCounts,
	assignees = [],
	assigneeCounts = {},
	workspaces = [],
	activeWorkspaceId = null,
	activeBoard = null,
	account = null,
}: SidebarProps) {
	const router = useRouter();
	const [collapsed, setCollapsed] = useState(false);
	const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT_WIDTH);
	const [dragWidth, setDragWidth] = useState<number | null>(null);
	const [dragging, setDragging] = useState(false);
	const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
	const [mobileOpen, setMobileOpen] = useState(false);
	const section = railSectionFor(activeView);
	const [pendingSearchFocus, setPendingSearchFocus] = useState(false);
	const storeActive = activeView != null && STORE_VIEWS.has(activeView);
	const toolsActive =
		activeView === ORDER_UPDATES_VIEW ||
		activeView === "metrics" ||
		activeView === "customers";
	const [storeOpen, setStoreOpen] = useState(storeActive);
	const [appsOpen, setAppsOpen] = useState(true);
	const [channelsOpen, setChannelsOpen] = useState(true);
	const [orderUpdatesOpen, setOrderUpdatesOpen] = useState(true);
	const [deskPane, setDeskPane] = useState<"helpdesk" | "marketing">("helpdesk");
	const [labelsOpen, setLabelsOpen] = useState(false);
	const [reasonsOpen, setReasonsOpen] = useState(true);
	const orderUpdatesCount = viewCounts?.orderUpdates ?? 0;
	const toolsItems: NavItem[] = [
		{
			label: "My Metrics",
			href: "/metrics",
			icon: ChartColumn,
			view: "metrics",
		},
		{
			label: "Workflows",
			href: `/main?view=${ORDER_UPDATES_VIEW}`,
			icon: Workflow,
			view: ORDER_UPDATES_VIEW,
			badge: orderUpdatesCount,
		},
	];
	const renderedWidth = dragWidth ?? sidebarWidth;

	useEffect(() => {
		const html = document.documentElement;
		const body = document.body;
		const previousHtmlOverflow = html.style.overflow;
		const previousBodyOverflow = body.style.overflow;
		html.style.overflow = "hidden";
		body.style.overflow = "hidden";
		return () => {
			html.style.overflow = previousHtmlOverflow;
			body.style.overflow = previousBodyOverflow;
		};
	}, []);

	useEffect(() => {
		function onOpen() {
			setMobileOpen(true);
		}
		window.addEventListener("puffin:open-sidebar", onOpen);
		return () => window.removeEventListener("puffin:open-sidebar", onOpen);
	}, []);

	useEffect(() => {
		if (!mobileOpen) return;
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") setMobileOpen(false);
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [mobileOpen]);

	useEffect(() => {
		try {
			setCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true");
			setSidebarWidth(readStoredSidebarWidth());
			const storedStore = localStorage.getItem(STORE_OPEN_KEY);
			if (storedStore === "false" && !storeActive) {
				setStoreOpen(false);
			} else if (storedStore === "true" || storeActive) {
				setStoreOpen(true);
			}
			if (localStorage.getItem(APPS_OPEN_KEY) === "false") setAppsOpen(false);
			if (localStorage.getItem(CHANNELS_OPEN_KEY) === "false")
				setChannelsOpen(false);
			const storedOrderUpdates = localStorage.getItem(ORDER_UPDATES_OPEN_KEY);
			if (storedOrderUpdates === "false" && !toolsActive) {
				setOrderUpdatesOpen(false);
			} else if (storedOrderUpdates === "true" || toolsActive) {
				setOrderUpdatesOpen(true);
			}
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
	}, [storeActive, toolsActive]);

	function expandSidebar() {
		setCollapsed(false);
		try {
			localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "false");
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
	}

	function toggleCollapsed() {
		setCollapsed((prev) => {
			const next = !prev;
			try {
				localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
			} catch {
				// Ignore storage access errors (private browsing, etc).
			}
			return next;
		});
	}

	function toggleStore() {
		setStoreOpen((prev) => {
			const next = !prev;
			try {
				localStorage.setItem(STORE_OPEN_KEY, String(next));
			} catch {
				// Ignore storage access errors (private browsing, etc).
			}
			return next;
		});
	}

	function toggleApps() {
		setAppsOpen((prev) => {
			const next = !prev;
			try {
				localStorage.setItem(APPS_OPEN_KEY, String(next));
			} catch {
				// Ignore storage access errors (private browsing, etc).
			}
			return next;
		});
	}

	function toggleChannels() {
		setChannelsOpen((prev) => {
			const next = !prev;
			try {
				localStorage.setItem(CHANNELS_OPEN_KEY, String(next));
			} catch {
				// Ignore storage access errors (private browsing, etc).
			}
			return next;
		});
	}

	function toggleOrderUpdates() {
		setOrderUpdatesOpen((prev) => {
			const next = !prev;
			try {
				localStorage.setItem(ORDER_UPDATES_OPEN_KEY, String(next));
			} catch {
				// Ignore storage access errors (private browsing, etc).
			}
			return next;
		});
	}

	function closeMobile() {
		setMobileOpen(false);
	}

	function persistCollapsed(next: boolean) {
		try {
			localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
	}

	function persistWidth(next: number) {
		const clamped = clampSidebarWidth(next);
		setSidebarWidth(clamped);
		try {
			localStorage.setItem(SIDEBAR_WIDTH_KEY, String(clamped));
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
		return clamped;
	}

	function handleResizePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
		event.preventDefault();
		dragRef.current = { startX: event.clientX, startWidth: renderedWidth };
		setDragging(true);
		setDragWidth(renderedWidth);
		event.currentTarget.setPointerCapture(event.pointerId);
		document.body.style.cursor = "ew-resize";
		document.body.style.userSelect = "none";
	}

	function handleResizePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
		if (!dragRef.current) return;
		const raw =
			dragRef.current.startWidth + (event.clientX - dragRef.current.startX);
		const next = Math.min(
			SIDEBAR_MAX_WIDTH,
			Math.max(SIDEBAR_MIN_WIDTH, raw),
		);
		setDragWidth(next);
	}

	function finishResize(event: ReactPointerEvent<HTMLDivElement>) {
		if (!dragRef.current) return;
		const raw =
			dragRef.current.startWidth + (event.clientX - dragRef.current.startX);
		const next = Math.min(
			SIDEBAR_MAX_WIDTH,
			Math.max(SIDEBAR_MIN_WIDTH, raw),
		);
		dragRef.current = null;
		setDragging(false);
		setDragWidth(null);
		if (event.currentTarget.hasPointerCapture(event.pointerId)) {
			event.currentTarget.releasePointerCapture(event.pointerId);
		}
		document.body.style.cursor = "";
		document.body.style.userSelect = "";
		if (next < SIDEBAR_MIN_WIDTH) {
			setCollapsed(true);
			persistCollapsed(true);
			return;
		}
		setCollapsed(false);
		persistCollapsed(false);
		persistWidth(next);
	}

	function handleResizeKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
		if (event.key === "ArrowRight") {
			event.preventDefault();
			setCollapsed(false);
			persistCollapsed(false);
			persistWidth(renderedWidth + 16);
		}
		if (event.key === "ArrowLeft") {
			event.preventDefault();
			const next = renderedWidth - 16;
			if (next < SIDEBAR_MIN_WIDTH) {
				setCollapsed(true);
				persistCollapsed(true);
				return;
			}
			persistWidth(next);
		}
	}

	function handleResizeDoubleClick() {
		setCollapsed(false);
		persistCollapsed(false);
		persistWidth(SIDEBAR_DEFAULT_WIDTH);
	}

	return (
		<>
			{mobileOpen && (
				<button
					type="button"
					aria-label="Close menu"
					className="fixed inset-0 z-40 bg-black/30 lg:hidden"
					onClick={closeMobile}
				/>
			)}
			<aside
				style={{ "--sidebar-width": `${renderedWidth}px` } as CSSProperties}
				className={`glass-workspace relative flex h-full shrink-0 flex-row max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:w-[280px] max-lg:transition-transform max-lg:duration-200 lg:z-20 lg:w-[var(--sidebar-width)] ${
					dragging ? "" : "lg:transition-[width] lg:duration-200"
				} ${mobileOpen ? "max-lg:translate-x-0" : "max-lg:-translate-x-full"}`}>
				<div className="slack-sidebar flex min-h-0 min-w-0 flex-1 flex-col">
					<div className="flex h-12 items-center gap-1 px-3">
						{workspaces.length > 1 ? (
							<select
								aria-label="Workspace"
								className="min-w-0 flex-1 truncate bg-transparent text-[15px] font-bold text-foreground"
								value={activeWorkspaceId ?? ""}
								onChange={(event) => {
									void switchWorkspace(event.target.value).then(() =>
										router.refresh(),
									);
								}}>
								{workspaces.map((workspace) => (
									<option key={workspace.id} value={workspace.id}>
										{workspace.name}
									</option>
								))}
							</select>
						) : (
							<span className="min-w-0 flex-1 truncate text-[15px] font-bold text-foreground">
								{workspaces[0]?.name ?? "Support"}
							</span>
						)}
						<button
							type="button"
							onClick={closeMobile}
							aria-label="Close menu"
							className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-foreground/60 hover:bg-white/50 dark:hover:bg-white/10 lg:hidden">
							<CloseIcon className="h-4 w-4" />
						</button>
					</div>

					<nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2">
						{(section === "home" ||
							section === "integrations" ||
							section === "store" ||
							section === "more") && (
							<>
								<div
									className="mb-2 grid grid-cols-2 rounded-lg bg-zinc-200/70 p-0.5 text-[12px] font-medium"
									role="tablist"
									aria-label="Desk">
									<button
										type="button"
										role="tab"
										aria-selected={deskPane === "helpdesk"}
										onClick={() => setDeskPane("helpdesk")}
										className={`rounded-md px-2 py-1 ${
											deskPane === "helpdesk"
												? "bg-white text-foreground shadow-sm"
												: "text-zinc-500"
										}`}>
										Helpdesk
									</button>
									<button
										type="button"
										role="tab"
										aria-selected={deskPane === "marketing"}
										onClick={() => setDeskPane("marketing")}
										className={`rounded-md px-2 py-1 ${
											deskPane === "marketing"
												? "bg-white text-foreground shadow-sm"
												: "text-zinc-500"
										}`}>
										Marketing
									</button>
								</div>
								{deskPane === "marketing" ? (
									<Link
										href="/integrations?app=klaviyo"
										onClick={closeMobile}
										className="slack-row rounded-md px-2 py-1.5 text-[14px] font-medium">
										Klaviyo
									</Link>
								) : (
									<>
								<Suspense fallback={<TicketSearchFallback collapsed={false} />}>
									<TicketSearch
										collapsed={false}
										onExpand={expandSidebar}
										onNavigate={closeMobile}
										requestFocus={pendingSearchFocus}
										onFocusHandled={() => setPendingSearchFocus(false)}
									/>
								</Suspense>
								<DeskLink href="/settings" label="Getting started" onNavigate={closeMobile} />
								<DeskLink href="/main" label="Home" onNavigate={closeMobile} />
								<DeskLink
									href="/main?view=open"
									label="All conversations"
									active={!activeBoard && !activeSavedViewId && activeView === "open"}
									onNavigate={closeMobile}
								/>
								<DeskLink
									href="/main?board=comments"
									label="Comments"
									active={activeBoard === "comments"}
									onNavigate={closeMobile}
								/>
								<DeskLink
									href="/main?view=spam"
									label="Spam"
									active={!activeSavedViewId && activeView === "spam"}
									onNavigate={closeMobile}
								/>
								<SidebarFolder
									label="Tools"
									listId="sidebar-order-updates-list"
									open={orderUpdatesOpen}
									onToggle={toggleOrderUpdates}
									items={[
										{
											label: "AI agent",
											href: "/settings/guidance",
											icon: ChartColumn,
										},
										{
											label: "Customer portal",
											href: "/portal",
											icon: Workflow,
										},
										toolsItems[1]!,
										{
											label: "Reports",
											href: "/metrics",
											icon: ChartColumn,
											view: "metrics",
										},
										{
											label: "Customers",
											href: "/customers",
											icon: CustomersIcon,
											view: "customers",
										},
									]}
									activeView={activeView}
									collapsed={false}
									onNavigate={closeMobile}
								/>
								<SidebarViews
									collapsed={false}
									activeView={activeView}
									activeSavedViewId={activeSavedViewId}
									activeBoard={activeBoard}
									counts={
										viewCounts ?? {
											open: openTicketCount,
											snoozed: 0,
											closed: 0,
											orderUpdates: 0,
										}
									}
									assignees={assignees}
									assigneeCounts={assigneeCounts}
									onNavigate={closeMobile}
								/>
								<DeskLink
									href="/settings/inboxes"
									label="Inboxes"
									onNavigate={closeMobile}
								/>
								<PlainFolder
									label="Labels"
									listId="sidebar-labels"
									open={labelsOpen}
									onToggle={() => setLabelsOpen((open) => !open)}
								/>
								<PlainFolder
									label="Contact reasons"
									listId="sidebar-contact-reasons"
									open={reasonsOpen}
									onToggle={() => setReasonsOpen((open) => !open)}>
									{VIEW_CATEGORIES.filter((category) => category !== "any").map(
										(category) => (
											<DeskLink
												key={category}
												href={`/main?view=open&saved=${category}&category=${category}&name=${encodeURIComponent(CATEGORY_LABELS[category])}`}
												label={CATEGORY_LABELS[category]}
												active={activeSavedViewId === category}
												onNavigate={closeMobile}
												nested
											/>
										),
									)}
								</PlainFolder>
									</>
								)}
							</>
						)}

					</nav>
					<div className="shrink-0 border-t border-zinc-200/80 px-3 py-2">
						<div className="mb-2 flex items-center gap-2">
							{account && (
								<div className="min-w-0 flex-1">
									<p className="truncate text-[13px] font-semibold text-foreground">
										{account.name}
									</p>
									<p className="truncate text-[11px] text-zinc-500">
										{account.role}
									</p>
								</div>
							)}
							<Link
								href="/settings"
								onClick={closeMobile}
								aria-current={activeView === "settings" ? "page" : undefined}
								className={`shrink-0 rounded-md px-2 py-1 text-[13px] font-medium ${
									activeView === "settings"
										? "bg-zinc-200 text-foreground"
										: "text-zinc-600 hover:bg-zinc-100 hover:text-foreground"
								}`}>
								Settings
							</Link>
						</div>
						<ThemeToggle />
					</div>
				</div>
				<div
					role="separator"
					aria-orientation="vertical"
					aria-label="Resize sidebar"
					aria-valuemin={SIDEBAR_MIN_WIDTH}
					aria-valuemax={SIDEBAR_MAX_WIDTH}
					aria-valuenow={Math.round(renderedWidth)}
					tabIndex={0}
					onPointerDown={handleResizePointerDown}
					onPointerMove={handleResizePointerMove}
					onPointerUp={finishResize}
					onPointerCancel={finishResize}
					onDoubleClick={handleResizeDoubleClick}
					onKeyDown={handleResizeKeyDown}
					title="Drag to resize"
					className={`group absolute inset-y-0 -right-1.5 z-20 hidden w-3 cursor-ew-resize touch-none lg:block ${
						dragging ? "bg-zinc-300/80" : "hover:bg-zinc-300/70"
					}`}>
					<span
						className={`pointer-events-none absolute left-1/2 top-1/2 h-8 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${
							dragging
								? "bg-zinc-500"
								: "bg-transparent group-hover:bg-zinc-400"
						}`}
					/>
				</div>
			</aside>
		</>
	);
}

function DeskLink({
	href,
	label,
	active = false,
	nested = false,
	onNavigate,
}: {
	href: string;
	label: string;
	active?: boolean;
	nested?: boolean;
	onNavigate?: () => void;
}) {
	return (
		<Link
			href={href}
			onClick={onNavigate}
			aria-current={active ? "page" : undefined}
			className={`slack-row flex items-center rounded-md py-[3px] text-[14px] font-medium ${
				nested ? "pl-6 pr-2" : "px-2"
			} ${active ? "slack-row-active" : ""}`}>
			<span className="min-w-0 flex-1 truncate">{label}</span>
		</Link>
	);
}

function PlainFolder({
	label,
	listId,
	open,
	onToggle,
	children,
}: {
	label: string;
	listId: string;
	open: boolean;
	onToggle: () => void;
	children?: ReactNode;
}) {
	return (
		<div className="mt-3">
			<div className="flex items-center rounded-md slack-row">
				<button
					type="button"
					onClick={onToggle}
					aria-expanded={open}
					aria-controls={listId}
					className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-2 py-[5px] text-left">
					<SectionCaret open={open} className="slack-section-label h-3 w-3" />
					<span className="slack-section-label truncate text-[13px] font-bold">
						{label}
					</span>
				</button>
			</div>
			<div
				className={`grid transition-[grid-template-rows] duration-200 ease-out ${
					open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
				}`}>
				<div className="overflow-hidden">
					<div
						id={listId}
						role="group"
						aria-label={label}
						inert={open ? undefined : true}
						className="flex flex-col gap-px py-0.5">
						{children}
					</div>
				</div>
			</div>
		</div>
	);
}

function SidebarFolder({
	label,
	listId,
	open,
	onToggle,
	items,
	activeView,
	collapsed,
	showHash = true,
	onNavigate,
}: {
	label: string;
	listId: string;
	open: boolean;
	onToggle: () => void;
	items: NavItem[];
	activeView: SidebarView | null;
	collapsed: boolean;
	showHash?: boolean;
	onNavigate?: () => void;
}) {
	if (collapsed) {
		return (
			<div className="mt-1 flex flex-col gap-0.5">
				{items.map((item) => (
					<FolderLink
						key={item.label}
						item={item}
						active={item.view === activeView}
						collapsed
						showHash={showHash}
						onNavigate={onNavigate}
					/>
				))}
			</div>
		);
	}

	return (
		<div className="group/folder mt-3">
			<div className="flex items-center rounded-md slack-row">
				<button
					type="button"
					onClick={onToggle}
					aria-expanded={open}
					aria-controls={listId}
					className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-2 py-[5px] text-left">
					<SectionCaret open={open} className="slack-section-label h-3 w-3" />
					<span className="slack-section-label truncate text-[13px] font-bold">
						{label}
					</span>
				</button>
			</div>
			<div
				className={`grid transition-[grid-template-rows] duration-200 ease-out ${
					open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
				}`}>
				<div className="overflow-hidden">
					<div
						id={listId}
						role="group"
						aria-label={label}
						inert={open ? undefined : true}
						className="flex flex-col gap-px py-0.5">
						{items.map((item) => (
							<FolderLink
								key={item.label}
								item={item}
								active={item.view === activeView}
								showHash={showHash}
								onNavigate={onNavigate}
							/>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}

function FolderLink({
	item,
	active,
	collapsed = false,
	showHash = true,
	onNavigate,
}: {
	item: NavItem;
	active: boolean;
	collapsed?: boolean;
	showHash?: boolean;
	onNavigate?: () => void;
}) {
	const Icon = item.icon;
	const badgeCount = item.badge ?? 0;
	const showBadge = badgeCount > 0;
	const title = collapsed
		? showBadge
			? `${item.label} (${badgeCount})`
			: item.label
		: undefined;

	return (
		<Link
			href={item.href}
			onClick={onNavigate}
			title={title}
			aria-label={showBadge ? `${item.label}, ${badgeCount}` : undefined}
			className={`flex items-center rounded-md text-[15px] font-medium transition-colors slack-row ${
				collapsed
					? "relative justify-center px-0 py-2"
					: "gap-2 py-[3px] pl-2 pr-2"
			} ${active ? "slack-row-active" : ""}`}>
			{collapsed ? (
				<span className="relative shrink-0">
					<Icon className="h-4 w-4" />
					{showBadge && <OpenCountBadge count={badgeCount} compact />}
				</span>
			) : (
				<>
					{showHash &&
						(item.view === ORDER_UPDATES_VIEW || item.view === "metrics") && (
							<span
								aria-hidden
								className="slack-hash flex h-4 w-4 shrink-0 items-center justify-center">
								<Icon className="h-4 w-4" />
							</span>
						)}
					<span className="min-w-0 flex-1 truncate">{item.label}</span>
					{showBadge && <OpenCountBadge count={badgeCount} />}
				</>
			)}
		</Link>
	);
}

function SectionCaret({
	open,
	className,
}: {
	open: boolean;
	className?: string;
}) {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			aria-hidden
			className={`${className ?? ""} origin-center transition-transform duration-200 ease-out ${
				open ? "rotate-0" : "-rotate-90"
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

function NavLink({
	item,
	activeView,
	collapsed,
	badge,
	badgeTone = "gold",
	badgeNoun = "open",
	onNavigate,
}: {
	item: NavItem;
	activeView: SidebarView | null;
	collapsed: boolean;
	badge?: number;
	badgeTone?: "gold" | "purple";
	badgeNoun?: "open" | "new";
	onNavigate?: () => void;
}) {
	const isActive = item.view === activeView;
	const Icon = item.icon;
	const badgeCount = badge ?? 0;
	const showBadge = badgeCount > 0;
	const title = collapsed
		? showBadge
			? `${item.label} (${badgeCount} ${badgeNoun})`
			: item.label
		: undefined;

	return (
		<Link
			href={item.href}
			onClick={onNavigate}
			title={title}
			aria-label={
				showBadge ? `${item.label}, ${badgeCount} ${badgeNoun}` : undefined
			}
			className={`flex items-center rounded-md text-[15px] font-medium transition-colors slack-row ${
				collapsed
					? "relative justify-center px-0 py-2"
					: "gap-2 py-[3px] pl-2 pr-2"
			} ${isActive ? "slack-row-active" : ""}`}>
			{collapsed ? (
				<span className="relative shrink-0">
					<Icon className="h-4 w-4" />
					{showBadge && (
						<OpenCountBadge count={badgeCount} compact tone={badgeTone} />
					)}
				</span>
			) : (
				<>
					<span className="min-w-0 flex-1 truncate">{item.label}</span>
					{showBadge && <OpenCountBadge count={badgeCount} tone={badgeTone} />}
				</>
			)}
		</Link>
	);
}

function OpenCountBadge({
	count,
	compact = false,
}: {
	count: number;
	compact?: boolean;
	tone?: "gold" | "purple";
}) {
	const label = count > 99 ? "99+" : String(count);
	const toneClass = "slack-count";

	return (
		<span
			aria-hidden
			className={
				compact
					? `absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full ${toneClass} px-1 text-[9px] font-bold leading-none`
					: `shrink-0 rounded-full ${toneClass} px-1.5 py-0.5 text-[11px] font-bold leading-none`
			}>
			{label}
		</span>
	);
}
