"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
	AlarmClock,
	Bell,
	ChevronDown,
	ChevronLeft,
	CircleCheck,
	CircleHelp,
	Inbox,
	LogOut,
	Plug,
	Search,
	Settings,
	StickyNote,
	Trash2,
	TriangleAlert,
} from "lucide-react";
import { signOutAction } from "@/app/main/sign-out-action";
import { MenuIcon } from "@/app/ticket-queue/_shared/icons";
import { formatAssigneeName } from "@/app/ticket-queue/_shared/format";
import type { TicketAssignee } from "@/app/ticket-queue/_shared/queue-types";
import {
	CATEGORY_LABELS,
	hrefForSavedView,
	VIEW_CATEGORIES,
} from "@/app/ticket-queue/queue/ticket-view-filters";
import {
	isPresence,
	type AgentPresence,
	type Presence,
} from "@/lib/presence";
import { UserMenu } from "./user-menu";

const COLLAPSED_KEY = "nooly-sidebar-collapsed";

export type DeskUser = {
	name: string;
	email: string;
	role: string;
};

type ShellProps = {
	user: DeskUser;
	storeName: string;
	assignees?: TicketAssignee[];
	assigneeCounts?: Record<string, number>;
	viewCounts?: { open: number; snoozed: number; closed: number };
	activeSavedId?: string | null;
	active: string;
	title?: string;
	showHeader?: boolean;
	fill?: boolean;
	children: ReactNode;
};

const REASONS = VIEW_CATEGORIES.filter((id) => id !== "any").map((id) => ({
	id,
	name: CATEGORY_LABELS[id],
	href: `/main?view=open&saved=open&category=${id}`,
}));

export function MobileMenuButton({ className }: { className?: string }) {
	return (
		<button
			type="button"
			aria-label="Open menu"
			onClick={() => window.dispatchEvent(new Event("nooly:open-sidebar"))}
			className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-foreground transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-900 lg:hidden ${className ?? ""}`}>
			<MenuIcon className="h-4 w-4" />
		</button>
	);
}

export function HelpdeskShell({
	user,
	storeName,
	assignees = [],
	assigneeCounts = {},
	viewCounts = { open: 0, snoozed: 0, closed: 0 },
	activeSavedId = null,
	active,
	title = "",
	showHeader = false,
	fill = true,
	children,
}: ShellProps) {
	const pathname = usePathname();
	const router = useRouter();
	const searchParams = useSearchParams();
	const urlQuery = searchParams.get("q") ?? "";
	const activeCategory = searchParams.get("category");
	const settingsOpen = pathname === "/settings" || pathname.startsWith("/settings/");
	const [collapsed, setCollapsed] = useState(false);
	const [mobileOpen, setMobileOpen] = useState(false);
	const [value, setValue] = useState(urlQuery);
	const [searching, setSearching] = useState(Boolean(urlQuery));
	const searchInputRef = useRef<HTMLInputElement>(null);
	const searchTimer = useRef<number | null>(null);
	const [accountOpen, setAccountOpen] = useState(false);
	const [userMenuOpen, setUserMenuOpen] = useState(false);
	const [notice, setNotice] = useState<"bell" | "help" | null>(null);
	const [presence, setPresence] = useState<Presence | null>(null);
	const [presentAgents, setPresentAgents] = useState<AgentPresence[]>([]);
	const presenceRef = useRef<Presence | null>(null);
	const presenceGeneration = useRef(0);
	const [groups, setGroups] = useState({
		views: true,
		team: true,
		reasons: true,
		tools: true,
	});
	const accountRef = useRef<HTMLDivElement>(null);
	const userMenuRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		try {
			setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "true");
		} catch {
			// Ignore storage access errors.
		}
	}, []);

	useEffect(() => {
		function open() {
			setMobileOpen(true);
		}
		window.addEventListener("nooly:open-sidebar", open);
		return () => window.removeEventListener("nooly:open-sidebar", open);
	}, []);

	useEffect(() => {
		if (document.activeElement === searchInputRef.current) return;
		setValue(urlQuery);
		if (urlQuery) setSearching(true);
	}, [urlQuery]);

	useEffect(() => {
		return () => {
			if (searchTimer.current) window.clearTimeout(searchTimer.current);
		};
	}, []);

	useEffect(() => {
		let stopped = false;

		async function load(init?: RequestInit) {
			const seen = presenceGeneration.current;
			try {
				const response = await fetch("/api/presence", init);
				if (!response.ok || stopped || seen !== presenceGeneration.current) return;
				const data = (await response.json()) as {
					status?: unknown;
					agents?: AgentPresence[];
				};
				if (stopped || seen !== presenceGeneration.current) return;
				if (Array.isArray(data.agents)) setPresentAgents(data.agents);
				if (isPresence(data.status)) {
					presenceRef.current = data.status;
					setPresence(data.status);
				}
			} catch {
				// The desk stays usable if a presence check fails.
			}
		}

		void load({ cache: "no-store" });
		const timer = window.setInterval(() => {
			void load({
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ ping: true }),
			});
		}, 20_000);
		return () => {
			stopped = true;
			window.clearInterval(timer);
		};
	}, []);

	function choosePresence(next: Presence) {
		presenceGeneration.current += 1;
		const seen = presenceGeneration.current;
		presenceRef.current = next;
		setPresence(next);
		void fetch("/api/presence", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ status: next }),
		})
			.then(async (response) => {
				if (!response.ok || seen !== presenceGeneration.current) return;
				const data = (await response.json()) as {
					status?: unknown;
					agents?: AgentPresence[];
				};
				if (seen !== presenceGeneration.current) return;
				if (Array.isArray(data.agents)) setPresentAgents(data.agents);
				if (isPresence(data.status)) {
					presenceRef.current = data.status;
					setPresence(data.status);
				}
			})
			.catch(() => {
				// The next check reads the status saved on the user.
			});
	}

	function goToSearch(next: string) {
		const trimmed = next.trim().slice(0, 200);
		if (!trimmed) {
			if (urlQuery) router.replace("/main");
			return;
		}
		if (trimmed === urlQuery) return;
		const params = new URLSearchParams();
		params.set("q", trimmed);
		router.replace(`/main?${params.toString()}`);
	}

	function scheduleSearch(next: string) {
		if (searchTimer.current) window.clearTimeout(searchTimer.current);
		searchTimer.current = window.setTimeout(() => {
			searchTimer.current = null;
			goToSearch(next);
		}, 200);
	}

	useEffect(() => {
		function close(event: MouseEvent) {
			if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
			if (!userMenuRef.current?.contains(event.target as Node)) setUserMenuOpen(false);
		}
		document.addEventListener("mousedown", close);
		return () => document.removeEventListener("mousedown", close);
	}, []);

	function persistCollapsed(next: boolean) {
		setCollapsed(next);
		try {
			localStorage.setItem(COLLAPSED_KEY, String(next));
		} catch {
			// Ignore storage access errors.
		}
	}

	const width = collapsed ? "w-[72px]" : "w-60";
	const mark = storeName.trim().charAt(0).toUpperCase() || "S";

	return (
		<div className="hd flex h-dvh overflow-hidden bg-background text-foreground">
			{mobileOpen ? (
				<button
					type="button"
					aria-label="Close menu"
					className="fixed inset-0 z-40 bg-black/30 lg:hidden"
					onClick={() => setMobileOpen(false)}
				/>
			) : null}
			<div className="flex shrink-0 flex-col py-2 pl-2 max-lg:contents">
				<aside
					className={`${width} flex min-h-0 flex-1 flex-col rounded-2xl border border-neutral-200 bg-white text-[13px] text-black shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:border-neutral-800 dark:bg-black dark:text-white max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:w-60 max-lg:rounded-none max-lg:rounded-r-2xl max-lg:shadow-xl ${
						mobileOpen ? "max-lg:translate-x-0" : "max-lg:-translate-x-full"
					}`}>
					<div className={`flex items-center gap-1 px-2 py-2 ${collapsed ? "flex-col" : ""}`}>
						<div ref={accountRef} className="relative min-w-0 flex-1">
							<button
								type="button"
								className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-black/5 dark:hover:bg-white/10"
								onClick={() => setAccountOpen((open) => !open)}>
								<span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-black text-[12px] font-semibold text-white dark:bg-white dark:text-black">
									{mark}
								</span>
								{collapsed ? null : (
									<>
										<span className="min-w-0 flex-1 truncate text-left text-sm font-semibold">
											{storeName}
										</span>
										<ChevronDown className="h-4 w-4 shrink-0 text-neutral-500" />
									</>
								)}
							</button>
							{accountOpen ? (
								<div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-xl border border-neutral-200 bg-white p-1 text-[13px] text-black shadow-lg dark:border-neutral-800 dark:bg-black dark:text-white">
									<Link
										href="/settings"
										className="block rounded-lg px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-900"
										onClick={() => setAccountOpen(false)}>
										Account settings
									</Link>
									<p className="px-3 py-2 text-neutral-500">{storeName}</p>
									<form action={signOutAction}>
										<button
											type="submit"
											className="flex w-full items-center gap-2 rounded-lg px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-900">
											<LogOut className="h-4 w-4" /> Log out
										</button>
									</form>
								</div>
							) : null}
						</div>
						<div className={`flex items-center ${collapsed ? "flex-col" : ""}`}>
							<button
								type="button"
								aria-label="Search"
								className="rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10"
								onClick={() => {
									setSearching((open) => !open);
									if (collapsed) persistCollapsed(false);
									requestAnimationFrame(() => searchInputRef.current?.focus());
								}}>
								<Search className="h-4 w-4" />
							</button>
							<button
								type="button"
								aria-label="Collapse sidebar"
								className="rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10 max-lg:hidden"
								onClick={() => persistCollapsed(!collapsed)}>
								<ChevronLeft className={`h-4 w-4 ${collapsed ? "rotate-180" : ""}`} />
							</button>
						</div>
					</div>
					{searching && !collapsed ? (
						<form
							className="px-3 pb-2"
							onSubmit={(event) => {
								event.preventDefault();
								if (searchTimer.current) window.clearTimeout(searchTimer.current);
								goToSearch(value);
							}}>
							<input
								ref={searchInputRef}
								type="search"
								value={value}
								onChange={(event) => {
									const next = event.target.value;
									setValue(next);
									scheduleSearch(next);
								}}
								placeholder="Search tickets and mail"
								autoComplete="off"
								spellCheck={false}
								enterKeyHint="search"
								title="Search by any text in a ticket or email"
								className="w-full rounded-full border border-neutral-300 bg-white px-3 py-1 text-[13px] text-black outline-none dark:border-neutral-700 dark:bg-black dark:text-white"
							/>
						</form>
					) : null}
					<nav
						className="mt-3 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3"
						onClick={() => setMobileOpen(false)}>
								<Folder
									label="Inbox"
									open={groups.views}
									collapsed={collapsed}
									onToggle={() => setGroups((g) => ({ ...g, views: !g.views }))}>
									{INBOX_ITEMS.map((item) => {
										const count = item.countKey ? viewCounts[item.countKey] : null;
										const teamSelected = assignees.some(
											(user) => user.id === activeSavedId,
										);
										const reasonSelected = REASONS.some(
											(item) => item.id === activeCategory,
										);
										return (
											<NavLink
												key={item.id}
												href={item.href}
												icon={collapsed ? undefined : item.icon}
												label={collapsed ? item.label.slice(0, 1) : item.label}
												badge={
													collapsed || count == null
														? undefined
														: count > 999
															? "999+"
															: String(count)
												}
												active={item.isActive(active) && !teamSelected && !reasonSelected}
											/>
										);
									})}
								</Folder>
								<Folder
									label="Team"
									open={groups.team}
									collapsed={collapsed}
									onToggle={() => setGroups((g) => ({ ...g, team: !g.team }))}>
									{assignees.map((member) => {
											const label = formatAssigneeName(member);
											const count = assigneeCounts[member.id] ?? 0;
											const status = presentAgents.find(
												(agent) => agent.id === member.id,
											)?.status;
											return (
												<NavLink
													key={member.id}
													href={hrefForSavedView({
														id: member.id,
														label,
														filter: {
															assigned_to: member.id,
															priority: "any",
															status: "any",
															category: "any",
														},
													})}
													icon={
														<PresenceDot status={status ?? "offline"} known={status != null} />
													}
													label={collapsed ? label.slice(0, 1).toUpperCase() : label}
													badge={collapsed ? undefined : count > 999 ? "999+" : String(count)}
													active={activeSavedId === member.id}
												/>
											);
										})}
								</Folder>
								<Folder
									label="Contact reasons"
									open={groups.reasons}
									collapsed={collapsed}
									onToggle={() =>
										setGroups((g) => ({ ...g, reasons: !g.reasons }))
									}>
									{REASONS.map((item) => (
										<NavLink
											key={item.id}
											href={item.href}
											label={collapsed ? item.name.slice(0, 1) : item.name}
											active={activeCategory === item.id}
										/>
									))}
								</Folder>
								<Folder
									label="Tools"
									open={groups.tools}
									collapsed={collapsed}
									onToggle={() => setGroups((g) => ({ ...g, tools: !g.tools }))}>
									<NavLink
										href="/memos"
										icon={
											collapsed ? undefined : (
												<StickyNote className="h-4 w-4 shrink-0" />
											)
										}
										label={collapsed ? "M" : "Memos"}
										active={active === "memos"}
									/>
									{user.role === "Admin" ? (
										<NavLink
											href="/integrations"
											icon={
												collapsed ? undefined : (
													<Plug className="h-4 w-4 shrink-0" />
												)
											}
											label={collapsed ? "I" : "Integrations"}
											active={active === "integrations"}
										/>
									) : null}
								</Folder>
					</nav>
					<div className="border-t border-neutral-200 p-3 dark:border-neutral-800">
						<div
							ref={userMenuRef}
							className={`relative flex items-center gap-1 ${collapsed ? "flex-col" : ""}`}>
							<button
								type="button"
								aria-haspopup="menu"
								aria-expanded={userMenuOpen}
								onClick={() => setUserMenuOpen((open) => !open)}
								className={`flex min-w-0 items-center gap-2 rounded-lg bg-neutral-100 text-left dark:bg-neutral-900 ${
									collapsed ? "justify-center p-1.5" : "flex-1 px-2 py-1.5"
								}`}>
								<span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-sm font-semibold dark:bg-neutral-800">
									{(user.name || user.email || "U").slice(0, 1).toUpperCase()}
									<span
										className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-neutral-200 dark:border-neutral-800 ${presenceDotClass(presence)}`}
									/>
								</span>
								{collapsed ? null : (
									<span className="min-w-0 flex-1">
										<span className="block truncate text-sm font-medium">
											{user.email || user.name}
										</span>
										<span className="block text-[11px] text-neutral-500">{user.role}</span>
									</span>
								)}
							</button>
							{userMenuOpen ? (
								<UserMenu
									name={user.name}
									email={user.email}
									presence={presence ?? "offline"}
									agents={presentAgents}
									onPresence={choosePresence}
									onClose={() => setUserMenuOpen(false)}
								/>
							) : null}
							<div
								className={`flex shrink-0 items-center gap-0.5 ${collapsed ? "flex-col" : ""}`}>
								<button
									type="button"
									aria-label="Notifications"
									className="rounded-md p-1 hover:bg-black/5 dark:hover:bg-white/10"
									onClick={() => setNotice(notice === "bell" ? null : "bell")}>
									<Bell className="h-4 w-4" />
								</button>
								<Link
									href="/settings"
									aria-label="Settings"
									aria-current={settingsOpen ? "page" : undefined}
									className={`rounded-md p-1 hover:bg-black/5 dark:hover:bg-white/10 ${
										settingsOpen ? "bg-black/10 dark:bg-white/15" : ""
									}`}
									onClick={() => setMobileOpen(false)}>
									<Settings className="h-4 w-4" />
								</Link>
								<button
									type="button"
									aria-label="Help"
									className="rounded-md p-1 hover:bg-black/5 dark:hover:bg-white/10"
									onClick={() => setNotice(notice === "help" ? null : "help")}>
									<CircleHelp className="h-4 w-4" />
								</button>
							</div>
						</div>
						{notice ? (
							<p className="mt-2 rounded-lg bg-neutral-100 px-2 py-1.5 text-[12px] text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">
								{notice === "bell"
									? "No new notifications."
									: "Help for this desk lives in Settings."}
							</p>
						) : null}
					</div>
				</aside>
			</div>
			<div className="flex min-w-0 flex-1 flex-col">
				{showHeader ? (
					<header className="flex h-14 shrink-0 items-center gap-3 bg-background px-5">
						<span className="lg:hidden">
							<MobileMenuButton />
						</span>
						<h1 className="truncate text-lg font-semibold">{title}</h1>
					</header>
				) : null}
				<div
					className={
						fill
							? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
							: "min-h-0 flex-1 overflow-auto"
					}>
					{children}
				</div>
			</div>
		</div>
	);
}

const INBOX_ITEMS: {
	id: string;
	label: string;
	href: string;
	icon: ReactNode;
	countKey?: "open" | "snoozed" | "closed";
	isActive: (active: string) => boolean;
}[] = [
	{
		id: "open",
		label: "Open",
		href: "/main?view=open",
		icon: <Inbox className="h-4 w-4 shrink-0" />,
		countKey: "open",
		isActive: (active) => active === "conversations" || active === "open",
	},
	{
		id: "closed",
		label: "Closed",
		href: "/main?view=closed",
		icon: <CircleCheck className="h-4 w-4 shrink-0" />,
		countKey: "closed",
		isActive: (active) => active === "resolved",
	},
	{
		id: "snoozed",
		label: "Snooze",
		href: "/main?view=snoozed",
		icon: <AlarmClock className="h-4 w-4 shrink-0" />,
		countKey: "snoozed",
		isActive: (active) => active === "pending",
	},
	{
		id: "spam",
		label: "Spam",
		href: "/main?view=spam",
		icon: <TriangleAlert className="h-4 w-4 shrink-0" />,
		isActive: (active) => active === "spam",
	},
	{
		id: "trash",
		label: "Trash",
		href: "/main?view=trash",
		icon: <Trash2 className="h-4 w-4 shrink-0" />,
		isActive: (active) => active === "hidden",
	},
];

function presenceDotClass(status: Presence | null): string {
	if (status === "busy") return "bg-amber-500";
	if (status === "offline") return "bg-red-500";
	if (status === "online") return "bg-emerald-500";
	return "bg-neutral-300";
}

function PresenceDot({ status, known = true }: { status: Presence; known?: boolean }) {
	return (
		<span
			className={`h-2 w-2 shrink-0 rounded-full ${known ? presenceDotClass(status) : "bg-neutral-300"}`}
			aria-hidden
		/>
	);
}

function NavLink({
	href,
	label,
	active,
	icon,
	badge,
	onClick,
}: {
	href: string;
	label: string;
	active?: boolean;
	icon?: ReactNode;
	badge?: string;
	onClick?: () => void;
}) {
	return (
		<Link
			href={href}
			onClick={onClick}
			className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${
				active
					? "bg-black/10 font-medium text-black dark:bg-white/15 dark:text-white"
					: "hover:bg-black/5 dark:hover:bg-white/10"
			}`}>
			{icon}
			<span className="min-w-0 flex-1 truncate">{label}</span>
			{badge ? <span className="text-[11px] text-neutral-500">{badge}</span> : null}
		</Link>
	);
}

function Folder({
	label,
	open,
	collapsed,
	onToggle,
	action,
	children,
}: {
	label: string;
	open: boolean;
	collapsed: boolean;
	onToggle: () => void;
	action?: ReactNode;
	children: ReactNode;
}) {
	if (collapsed) return <div className="pt-2">{children}</div>;
	return (
		<div className="pt-3">
			<div className="flex items-center pr-1">
				<button
					type="button"
					className="flex min-w-0 flex-1 items-center gap-1 px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-neutral-500"
					onClick={(event) => {
						event.stopPropagation();
						onToggle();
					}}>
					<ChevronDown className={`h-3 w-3 ${open ? "" : "-rotate-90"}`} />
					{label}
				</button>
				{action}
			</div>
			{open ? children : null}
		</div>
	);
}
