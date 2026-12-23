"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
	AlarmClock,
	Bell,
	Bot,
	ChartColumn,
	Check,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	CircleCheck,
	CircleHelp,
	Home,
	Inbox,
	ListChecks,
	LogOut,
	Mail,
	Menu,
	MessageCircle,
	MessagesSquare,
	Plus,
	Search,
	Settings,
	StickyNote,
	Tag,
	Trash2,
	TriangleAlert,
	Users,
	type LucideIcon,
} from "lucide-react";
import { SignOutButton } from "@/app/main/sign-out-button";
import { UserMenu } from "./user-menu";
import { switchWorkspace } from "@/app/ticket-queue/shell/switch-workspace";
import { SETTINGS_GROUPS } from "@/app/settings/settings-nav";
import type { DeskData } from "@/lib/analytics/desk-types";
import {
	CATEGORY_LABELS,
	EMPTY_TICKET_VIEW_FILTER,
	VIEW_CATEGORIES,
	type SavedTicketView,
} from "@/app/ticket-queue/queue/ticket-view-filters";
import { createConversation } from "./actions";
import {
	AUTO_OFFLINE_KEY,
	DEFAULT_GROUPS,
	GLASS_KEY,
	PREFS_EVENT,
	SCENE_KEY,
	SIDEBAR_COLLAPSED_KEY,
	SIDEBAR_GROUPS_KEY,
	SIDEBAR_MODE_KEY,
	presenceDot,
	readPref,
	readPresence,
	writePref,
	type DeskGroups,
	type Presence,
} from "./desk-prefs";
import { createSavedView, hrefForDeskView, readSavedViews } from "./desk-views";

const SETTINGS_RETURN_KEY = "puffin-settings-return";

type ShellProps = {
	desk: DeskData;
	active: string;
	title: string;
	actions?: ReactNode;
	children: ReactNode;
	fullScreen?: boolean;
	onFullScreen?: (value: boolean) => void;
	fill?: boolean;
	showHeader?: boolean;
	inboxChannel?: "" | "gmail";
	activeInboxId?: string;
	settings?: boolean;
};

type CreateMode = "conversation" | "view" | "label" | null;

function navIcon(Icon: LucideIcon) {
	return <Icon className="h-3.5 w-3.5 shrink-0" />;
}

function inboxIsActive(
	item: { id: string; label: string },
	inboxes: { id: string; label: string }[],
	gmailMailbox: string | null,
	channel: "" | "gmail",
	activeInboxId: string,
) {
	if (channel !== "gmail") return false;
	if (activeInboxId) return activeInboxId === item.id;
	if (inboxes.length === 1) return true;
	return item.label.toLowerCase() === (gmailMailbox ?? "").toLowerCase();
}

function rememberSettingsReturn(pathname: string) {
	if (
		pathname === "/settings" ||
		pathname.startsWith("/settings/") ||
		pathname === "/integrations" ||
		pathname.startsWith("/integrations/")
	) {
		return;
	}
	try {
		sessionStorage.setItem(
			SETTINGS_RETURN_KEY,
			`${pathname}${window.location.search}`,
		);
	} catch {
		// Private mode can block storage; back still returns home.
	}
}

export function HelpdeskShell({
	desk,
	active,
	title,
	actions,
	children,
	fullScreen = false,
	onFullScreen,
	fill = false,
	showHeader = true,
	inboxChannel = "",
	activeInboxId = "",
	settings,
}: ShellProps) {
	const router = useRouter();
	const pathname = usePathname();
	const settingsOpen =
		settings ??
		(pathname === "/settings" ||
			pathname.startsWith("/settings/") ||
			pathname === "/integrations" ||
			pathname.startsWith("/integrations/"));
	const [collapsed, setCollapsed] = useState(false);
	const [mobileOpen, setMobileOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [searching, setSearching] = useState(false);
	const [accountOpen, setAccountOpen] = useState(false);
	const [switchOpen, setSwitchOpen] = useState(false);
	const [accountQuery, setAccountQuery] = useState("");
	const [createOpen, setCreateOpen] = useState(false);
	const [createMode, setCreateMode] = useState<CreateMode>(null);
	const [groups, setGroups] = useState<DeskGroups>(DEFAULT_GROUPS);
	const [notice, setNotice] = useState<"bell" | "help" | null>(null);
	const [noticeBody, setNoticeBody] = useState<ReactNode>(null);
	const [userMenuOpen, setUserMenuOpen] = useState(false);
	const [savedViews, setSavedViews] = useState<SavedTicketView[]>([]);
	const [presence, setPresence] = useState<Presence>("online");
	const [floating, setFloating] = useState(false);
	const [scene, setScene] = useState("gradient");
	const [glass, setGlass] = useState("frosted");
	const accountRef = useRef<HTMLDivElement>(null);
	const createRef = useRef<HTMLDivElement>(null);
	const userMenuRef = useRef<HTMLDivElement>(null);
	const searchRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		function open() {
			setMobileOpen(true);
		}
		window.addEventListener("puffin:open-sidebar", open);
		return () => window.removeEventListener("puffin:open-sidebar", open);
	}, []);

	useEffect(() => {
		function syncPrefs() {
			setCollapsed(readPref(SIDEBAR_COLLAPSED_KEY) === "1");
			setPresence(readPresence());
			setFloating(readPref(SIDEBAR_MODE_KEY) === "floating");
			setScene(readPref(SCENE_KEY) || "gradient");
			setGlass(readPref(GLASS_KEY) || "frosted");
			try {
				const raw = readPref(SIDEBAR_GROUPS_KEY);
				if (raw) setGroups({ ...DEFAULT_GROUPS, ...(JSON.parse(raw) as DeskGroups) });
			} catch {
				setGroups(DEFAULT_GROUPS);
			}
			setSavedViews(readSavedViews());
		}
		syncPrefs();
		window.addEventListener(PREFS_EVENT, syncPrefs);
		window.addEventListener("storage", syncPrefs);
		return () => {
			window.removeEventListener(PREFS_EVENT, syncPrefs);
			window.removeEventListener("storage", syncPrefs);
		};
	}, []);

	useEffect(() => {
		if (readPref(AUTO_OFFLINE_KEY) === "0") return;
		let timer = window.setTimeout(() => {
			writePref("puffin-presence", "offline");
			setPresence("offline");
		}, 15 * 60 * 1000);
		function bump() {
			window.clearTimeout(timer);
			timer = window.setTimeout(() => {
				if (readPref(AUTO_OFFLINE_KEY) === "0") return;
				writePref("puffin-presence", "offline");
				setPresence("offline");
			}, 15 * 60 * 1000);
		}
		window.addEventListener("pointerdown", bump);
		window.addEventListener("keydown", bump);
		return () => {
			window.clearTimeout(timer);
			window.removeEventListener("pointerdown", bump);
			window.removeEventListener("keydown", bump);
		};
	}, []);

	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
				event.preventDefault();
				setCollapsed(false);
				setSearching(true);
				window.setTimeout(() => searchRef.current?.focus(), 0);
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	useEffect(() => {
		function close(event: MouseEvent) {
			if (!accountRef.current?.contains(event.target as Node)) {
				setAccountOpen(false);
				setSwitchOpen(false);
			}
			if (!createRef.current?.contains(event.target as Node))
				setCreateOpen(false);
			if (!userMenuRef.current?.contains(event.target as Node))
				setUserMenuOpen(false);
		}
		document.addEventListener("mousedown", close);
		return () => document.removeEventListener("mousedown", close);
	}, []);

	const hidden = fullScreen;
	const width = collapsed ? "w-[72px]" : "w-60";
	const needle = query.trim().toLowerCase();
	const show = (label: string) => !needle || label.toLowerCase().includes(needle);
	const accounts = desk.workspaces.filter((workspace) =>
		`${workspace.name} ${workspace.id}`
			.toLowerCase()
			.includes(accountQuery.trim().toLowerCase()),
	);
	const reasons = VIEW_CATEGORIES.filter((category) => category !== "any").map(
		(category) => ({
			id: category,
			name: CATEGORY_LABELS[category],
		}),
	);

	function openSettings() {
		rememberSettingsReturn(pathname);
		router.push("/settings");
	}

	function closeSettings() {
		let back = "/metrics/dashboard";
		try {
			const stored = sessionStorage.getItem(SETTINGS_RETURN_KEY);
			sessionStorage.removeItem(SETTINGS_RETURN_KEY);
			if (
				stored &&
				stored.startsWith("/") &&
				!stored.startsWith("/settings") &&
				!stored.startsWith("/integrations") &&
				!stored.startsWith("/marketing")
			) {
				back = stored;
			}
		} catch {
			// Fall back to home.
		}
		router.push(back);
	}

	function toggleCollapsed() {
		const next = !collapsed;
		setCollapsed(next);
		writePref(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
	}

	function toggleGroup(key: keyof DeskGroups) {
		setGroups((current) => {
			const next = { ...current, [key]: !current[key] };
			writePref(SIDEBAR_GROUPS_KEY, JSON.stringify(next));
			return next;
		});
	}

	async function openNotifications() {
		setUserMenuOpen(false);
		if (notice === "bell") {
			setNotice(null);
			return;
		}
		setNotice("bell");
		setNoticeBody("Checking notifications…");
		try {
			const response = await fetch("/api/ticket-alerts", { cache: "no-store" });
			if (!response.ok) {
				setNoticeBody("Connect this store to receive ticket alerts.");
				return;
			}
			const snapshot = (await response.json()) as {
				openTicketIds?: string[];
				myTickets?: { id: string }[];
			};
			const openCount = snapshot.openTicketIds?.length ?? 0;
			const mineCount = snapshot.myTickets?.length ?? 0;
			if (!openCount && !mineCount) {
				setNoticeBody("No new notifications.");
				return;
			}
			setNoticeBody(
				<span>
					{openCount} unassigned open {openCount === 1 ? "ticket" : "tickets"}
					{mineCount ? ` · ${mineCount} assigned to you` : ""}.{" "}
					<Link href="/main?view=open&saved=open&status=open&name=Open%20tickets" className="underline">
						Open tickets
					</Link>
				</span>,
			);
		} catch {
			setNoticeBody("Notifications could not be loaded.");
		}
	}

	const pageBackground =
		scene === "solid"
			? "bg-[#eef2ff]"
			: scene === "none"
				? "bg-[var(--hd-page)]"
				: "bg-[radial-gradient(circle_at_top,_#f8fafc,_var(--hd-page))]";

	return (
		<div
			className={`hd flex h-dvh overflow-hidden text-[var(--hd-text)] ${pageBackground} ${
				glass === "frosted" ? "backdrop-blur-[1px]" : ""
			}`}>
			{hidden || !mobileOpen ? null : (
				<button
					type="button"
					aria-label="Close menu"
					className="fixed inset-0 z-40 bg-black/30 lg:hidden"
					onClick={() => setMobileOpen(false)}
				/>
			)}
			{hidden ? null : (
				<div
					className={`flex shrink-0 flex-col py-2 pl-2 max-lg:contents ${
						floating ? "lg:py-3 lg:pl-3" : ""
					}`}>
					<aside
						className={`bw ${width} flex min-h-0 flex-1 flex-col rounded-2xl border border-zinc-200 bg-[#F2F2F2] text-[13px] shadow-[0_1px_2px_rgba(24,24,27,0.04)] max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:w-60 max-lg:rounded-none max-lg:rounded-r-2xl max-lg:shadow-xl ${
							floating ? "lg:shadow-lg" : ""
						} ${mobileOpen ? "max-lg:translate-x-0" : "max-lg:-translate-x-full"}`}>
						<div
							className={`flex items-center gap-1 px-2 py-2 ${collapsed ? "flex-col" : ""}`}>
							<div ref={accountRef} className="relative min-w-0 flex-1">
								<button
									type="button"
									className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-black/5"
									onClick={() => setAccountOpen((open) => !open)}>
									<Image
										src="/puffin.jpg"
										alt=""
										width={28}
										height={28}
										className="h-7 w-7 shrink-0 rounded-md object-cover"
									/>
									{collapsed ? null : (
										<>
											<span className="min-w-0 flex-1 truncate text-left text-sm font-semibold">
												{desk.accountName}
											</span>
											<ChevronDown className="h-4 w-4 shrink-0 text-[#6B7280]" />
										</>
									)}
								</button>
								{accountOpen ? (
									<div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-xl bg-white p-1 text-[13px] shadow-lg">
										<Link
											href="/settings"
											onClick={() => rememberSettingsReturn(pathname)}
											className="block rounded-lg px-3 py-2 hover:bg-[#F3F4F6]">
											Account settings
										</Link>
										<button
											type="button"
											className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-[#F3F4F6]"
											onClick={() => setSwitchOpen((open) => !open)}>
											Switch account <ChevronRight className="h-4 w-4" />
										</button>
										{switchOpen ? (
											<div className="mx-1 mb-1 rounded-lg border border-[#E5E7EB] p-2">
												<input
													value={accountQuery}
													onChange={(event) =>
														setAccountQuery(event.target.value)
													}
													placeholder="Search accounts"
													className="mb-2 w-full rounded-md border border-[#E5E7EB] px-2 py-1 text-[13px] outline-none"
												/>
												<ul className="max-h-48 overflow-auto">
													{accounts.map((workspace) => (
														<li key={workspace.id}>
															<button
																type="button"
																className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-[#F3F4F6]"
																onClick={() => {
																	void switchWorkspace(workspace.id).then(() =>
																		router.push("/home"),
																	);
																}}>
																<span className="mt-0.5 w-4">
																	{workspace.id === desk.accountId ? (
																		<Check className="h-4 w-4" />
																	) : null}
																</span>
																<span>
																	<span className="block font-medium">
																		{workspace.name}
																	</span>
																	<span className="block text-[11px] text-[#6B7280]">
																		{workspace.role} ·{" "}
																		{workspace.id.slice(0, 8)}
																	</span>
																</span>
															</button>
														</li>
													))}
												</ul>
											</div>
										) : null}
										<Link
											href="/settings/store"
											onClick={() => rememberSettingsReturn(pathname)}
											className="block w-full rounded-lg px-3 py-2 text-left hover:bg-[#F3F4F6]">
											Add new account
										</Link>
										<SignOutButton className="flex w-full items-center gap-2 rounded-lg px-3 py-2 hover:bg-[#F3F4F6]">
											<LogOut className="h-4 w-4" /> Log out
										</SignOutButton>
									</div>
								) : null}
							</div>
							<div
								className={`flex items-center ${collapsed ? "flex-col" : ""}`}>
								<button
									type="button"
									aria-label="Search"
									className="rounded-md p-1.5 hover:bg-black/5"
									onClick={() => {
										if (collapsed) {
											setCollapsed(false);
											writePref(SIDEBAR_COLLAPSED_KEY, "0");
										}
										setSearching((open) => !open);
									}}>
									<Search className="h-4 w-4" />
								</button>
								<div ref={createRef} className="relative">
									<button
										type="button"
										aria-label="Create"
										className="rounded-md p-1.5 hover:bg-black/5"
										onClick={() => setCreateOpen((open) => !open)}>
										<Plus className="h-4 w-4" />
									</button>
									{createOpen ? (
										<div className="absolute left-0 top-full z-30 mt-1 w-48 rounded-xl bg-white p-1 shadow-lg">
											<button
												type="button"
												className="block w-full rounded-lg px-3 py-2 text-left hover:bg-[#F3F4F6]"
												onClick={() => {
													setCreateOpen(false);
													setCreateMode("conversation");
												}}>
												New conversation
											</button>
											<p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-[#6B7280]">
												Organize
											</p>
											<Link
												href="/settings/inboxes/new"
												onClick={() => rememberSettingsReturn(pathname)}
												className="block rounded-lg px-3 py-2 hover:bg-[#F3F4F6]">
												New inbox
											</Link>
											<button
												type="button"
												className="block w-full rounded-lg px-3 py-2 text-left hover:bg-[#F3F4F6]"
												onClick={() => {
													setCreateOpen(false);
													setCreateMode("view");
												}}>
												New view
											</button>
											<button
												type="button"
												className="block w-full rounded-lg px-3 py-2 text-left hover:bg-[#F3F4F6]"
												onClick={() => {
													setCreateOpen(false);
													setCreateMode("label");
												}}>
												New label
											</button>
										</div>
									) : null}
								</div>
								<button
									type="button"
									aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
									className="rounded-md p-1.5 hover:bg-black/5"
									onClick={toggleCollapsed}>
									<ChevronLeft
										className={`h-4 w-4 ${collapsed ? "rotate-180" : ""}`}
									/>
								</button>
							</div>
						</div>
						{searching && !collapsed ? (
							<div className="px-3 pb-2">
								<input
									ref={searchRef}
									value={query}
									onChange={(event) => setQuery(event.target.value)}
									placeholder="Search"
									className="w-full rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-[13px] outline-none"
								/>
							</div>
						) : null}
						<nav
							className="mt-3 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3"
							onClick={(event) => {
								const target = event.target as HTMLElement;
								const link = target.closest("a");
								if (link?.getAttribute("href")?.startsWith("/settings")) {
									rememberSettingsReturn(pathname);
								}
								setMobileOpen(false);
							}}>
							{settingsOpen ? (
								<SettingsMenu
									collapsed={collapsed}
									isAdmin={desk.user.role === "Administrator"}
									pathname={pathname}
									show={show}
									onBack={closeSettings}
								/>
							) : (
								<>
									{show("Portal") ? (
										<NavLink
											href="/home"
											label="Portal"
											hideLabel={collapsed}
											icon={navIcon(Home)}
											active={active === "portal"}
										/>
									) : null}
									{show("Getting started") ? (
										<NavLink
											href="/onboarding/getting-started"
											label="Getting started"
											hideLabel={collapsed}
											icon={navIcon(ListChecks)}
											active={active === "getting-started"}
											badge={`${desk.onboarding.done}/${desk.onboarding.total}`}
										/>
									) : null}
									{show("All conversations") ? (
										<NavLink
											href="/main?view=open&istatus=all"
											label="All conversations"
											hideLabel={collapsed}
											icon={navIcon(MessagesSquare)}
											active={active === "conversations" && !inboxChannel}
										/>
									) : null}
									<Folder
										label="Tools"
										open={groups.tools || Boolean(needle)}
										collapsed={collapsed}
										onToggle={() => toggleGroup("tools")}>
										{show("Memos") ? (
											<NavLink
												href="/memos"
												label="Memos"
												hideLabel={collapsed}
												collapsedLabel="M"
												icon={navIcon(StickyNote)}
												active={active === "memos"}
											/>
										) : null}
										{show("AI agent") ? (
											<NavLink
												href="/settings/guidance"
												label="AI agent"
												hideLabel={collapsed}
												icon={navIcon(Bot)}
												dot
												active={active === "ai-agent"}
											/>
										) : null}
										{show("Reports") ? (
											<NavLink
												href="/metrics"
												label="Reports"
												hideLabel={collapsed}
												icon={navIcon(ChartColumn)}
												active={active === "metrics"}
											/>
										) : null}
										{show("Metrics") ? (
											<NavLink
												href="/metrics/dashboard"
												label="Metrics"
												hideLabel={collapsed}
												icon={navIcon(ChartColumn)}
												active={active === "metrics-dashboard"}
											/>
										) : null}
										{show("Customers") ? (
											<NavLink
												href="/customers"
												label="Customers"
												hideLabel={collapsed}
												icon={navIcon(Users)}
												active={active === "customers"}
											/>
										) : null}
									</Folder>
									<Folder
										label="Views"
										open={groups.views || Boolean(needle)}
										collapsed={collapsed}
										onToggle={() => toggleGroup("views")}>
										{show("Open tickets") ? (
											<NavLink
												href="/main?view=open&saved=open&status=open&name=Open%20tickets"
												label="Open tickets"
												hideLabel={collapsed}
												icon={navIcon(Inbox)}
												active={active === "open"}
											/>
										) : null}
										{show("Pending") ? (
											<NavLink
												href="/main?view=snoozed"
												label="Pending"
												hideLabel={collapsed}
												icon={navIcon(AlarmClock)}
												active={active === "pending"}
											/>
										) : null}
										{show("Resolved tickets") ? (
											<NavLink
												href="/main?view=closed"
												label="Resolved tickets"
												hideLabel={collapsed}
												icon={navIcon(CircleCheck)}
												active={active === "resolved"}
											/>
										) : null}
										{show("Spam") ? (
											<NavLink
												href="/main?view=spam"
												label="Spam"
												hideLabel={collapsed}
												icon={navIcon(TriangleAlert)}
												active={active === "spam"}
											/>
										) : null}
										{show("Trash") ? (
											<NavLink
												href="/main?view=trash"
												label="Trash"
												hideLabel={collapsed}
												icon={navIcon(Trash2)}
												active={active === "trash"}
											/>
										) : null}
										{savedViews
											.filter((view) => show(view.label))
											.map((view) => (
												<NavLink
													key={view.id}
													href={hrefForDeskView(view)}
													label={view.label}
													hideLabel={collapsed}
													icon={navIcon(ListChecks)}
												/>
											))}
									</Folder>
									<Folder
										label="Inboxes"
										open={groups.inboxes || Boolean(needle)}
										collapsed={collapsed}
										onToggle={() => toggleGroup("inboxes")}
										action={
											<Link
												href="/settings/inboxes/new"
												aria-label="New inbox"
												onClick={() => rememberSettingsReturn(pathname)}
												className="rounded-md p-1 text-[#6B7280] hover:bg-black/5">
												<Plus className="h-3.5 w-3.5" />
											</Link>
										}>
										{desk.mailInboxes
											.filter((item) => show(item.label))
											.map((item) => (
												<NavLink
													key={item.id}
													href={
														item.id === "gmail"
															? "/main?view=open&channel=gmail"
															: `/main?view=open&channel=gmail&inbox=${item.id}`
													}
													label={item.label}
													hideLabel={collapsed}
													icon={navIcon(Mail)}
													active={inboxIsActive(
														item,
														desk.mailInboxes,
														desk.gmailMailbox,
														inboxChannel,
														activeInboxId,
													)}
												/>
											))}
									</Folder>
									<Folder
										label="Labels"
										open={groups.labels || Boolean(needle)}
										collapsed={collapsed}
										onToggle={() => toggleGroup("labels")}
										action={
											<Link
												href="/settings/labels"
												aria-label="Manage labels"
												onClick={() => rememberSettingsReturn(pathname)}
												className="rounded-md p-1 text-[#6B7280] hover:bg-black/5">
												<Plus className="h-3.5 w-3.5" />
											</Link>
										}>
										{desk.facets.labels
											.filter((item) => show(item.name))
											.map((item) => (
												<NavLink
													key={item.id}
													href={`/main?view=open&label=${item.id}`}
													label={item.name}
													hideLabel={collapsed}
													icon={navIcon(Tag)}
												/>
											))}
										{desk.facets.labels.length === 0 && !collapsed ? (
											<p className="px-2 py-1 text-[12px] text-[#6B7280]">
												No labels yet
											</p>
										) : null}
									</Folder>
									<Folder
										label="Contact reasons"
										open={groups.reasons || Boolean(needle)}
										collapsed={collapsed}
										onToggle={() => toggleGroup("reasons")}>
										{reasons
											.filter((item) => show(item.name))
											.map((item) => (
												<NavLink
													key={item.id}
													href={`/main?view=open&saved=${item.id}&category=${item.id}&name=${encodeURIComponent(item.name)}`}
													label={item.name}
													hideLabel={collapsed}
													icon={navIcon(MessageCircle)}
												/>
											))}
									</Folder>
								</>
							)}
						</nav>
						<div className="border-t border-black/5 p-3">
							{collapsed ? null : (
								<div className="mb-3 flex items-center justify-between text-[12px]">
									<span className="rounded-full bg-white px-2 py-0.5 font-medium">
										Free
									</span>
									<span className="text-[#6B7280]">No app charge</span>
								</div>
							)}
							<div
								ref={userMenuRef}
								className={`relative flex items-center gap-1 ${collapsed ? "flex-col" : ""}`}>
								<button
									type="button"
									aria-haspopup="menu"
									aria-expanded={userMenuOpen}
									onClick={() => {
										setNotice(null);
										setUserMenuOpen((open) => !open);
									}}
									className={`flex min-w-0 items-center gap-2 rounded-lg bg-white text-left ${collapsed ? "justify-center p-1.5" : "flex-1 px-2 py-1.5"}`}>
									<span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F2F2F2] text-sm font-semibold">
										{(desk.user.name || "U").slice(0, 1).toUpperCase()}
										<span
											className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white ${presenceDot(presence)}`}
										/>
									</span>
									{collapsed ? null : (
										<span className="min-w-0 flex-1">
											<span className="block truncate text-sm font-medium">
												{desk.user.name}
											</span>
											<span className="block text-[11px] text-[#6B7280]">
												{desk.user.role}
											</span>
										</span>
									)}
								</button>
								{userMenuOpen ? (
									<UserMenu
										name={desk.user.name}
										email={desk.user.email}
										accountId={desk.accountId}
										accountName={desk.accountName}
										workspaces={desk.workspaces}
										agentCount={desk.facets.agents.length}
										onClose={() => setUserMenuOpen(false)}
										onPresence={setPresence}
									/>
								) : null}
								<div
									className={`flex shrink-0 items-center ${collapsed ? "flex-col" : ""} gap-0.5`}>
									<button
										type="button"
										aria-label="Notifications"
										className="rounded-md p-1 hover:bg-black/5"
										onClick={() => void openNotifications()}>
										<Bell className="h-4 w-4" />
									</button>
									<button
										type="button"
										aria-label="Settings"
										aria-current={settingsOpen ? "page" : undefined}
										className={`rounded-md p-1 hover:bg-black/5 ${settingsOpen ? "bg-black/10" : ""}`}
										onClick={openSettings}>
										<Settings className="h-4 w-4" />
									</button>
									<button
										type="button"
										aria-label="Help"
										className="rounded-md p-1 hover:bg-black/5"
										onClick={() => {
											setUserMenuOpen(false);
											setNotice(notice === "help" ? null : "help");
											setNoticeBody(
												<span className="flex flex-col gap-1">
													<Link href="/onboarding/getting-started" className="underline">
														Getting started
													</Link>
													<Link href="/settings/guidance" className="underline">
														AI agent
													</Link>
												</span>,
											);
										}}>
										<CircleHelp className="h-4 w-4" />
									</button>
								</div>
							</div>
							{notice ? (
								<div className="mt-2 rounded-lg bg-white px-2 py-1.5 text-[12px] text-[#52525B]">
									{noticeBody}
								</div>
							) : null}
						</div>
					</aside>
				</div>
			)}
			<div className="flex min-w-0 flex-1 flex-col">
				{showHeader ? (
					<header className="flex h-14 shrink-0 items-center justify-between gap-3 px-5">
						<div className="flex min-w-0 items-center gap-2">
							<button
								type="button"
								aria-label="Open menu"
								className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-black/5 lg:hidden"
								onClick={() => setMobileOpen(true)}>
								<Menu className="h-4 w-4" />
							</button>
							<h1 className="truncate text-lg font-semibold">{title}</h1>
						</div>
						<div className="flex items-center gap-2">
							{onFullScreen ? (
								<button
									type="button"
									className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1.5 text-[13px]"
									onClick={() => onFullScreen(!fullScreen)}>
									{fullScreen ? "Exit full screen" : "Full screen"}
								</button>
							) : null}
							{actions}
						</div>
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
			{createMode ? (
				<CreateDialog
					mode={createMode}
					accountId={desk.accountId}
					onClose={() => setCreateMode(null)}
					onCreated={(href) => {
						if (href.startsWith("/settings")) rememberSettingsReturn(pathname);
						setCreateMode(null);
						router.push(href);
						router.refresh();
					}}
				/>
			) : null}
		</div>
	);
}

function CreateDialog({
	mode,
	accountId,
	onClose,
	onCreated,
}: {
	mode: Exclude<CreateMode, null>;
	accountId: string;
	onClose: () => void;
	onCreated: (href: string) => void;
}) {
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [email, setEmail] = useState("");
	const [name, setName] = useState("");
	const [message, setMessage] = useState("");
	const [category, setCategory] = useState("general_inquiry");
	const [viewName, setViewName] = useState("");
	const [labelName, setLabelName] = useState("");

	async function submit() {
		setPending(true);
		setError(null);
		if (mode === "conversation") {
			const result = await createConversation({ email, name, message, category });
			setPending(false);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			onCreated(`/main?view=open&ticket=${result.ticketId}`);
			return;
		}
		if (mode === "view") {
			const view = createSavedView(viewName, {
				...EMPTY_TICKET_VIEW_FILTER,
				status: "open",
			});
			setPending(false);
			onCreated(hrefForDeskView(view));
			return;
		}
		const response = await fetch(`/api/accounts/${accountId}/labels`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: labelName }),
		});
		const body = (await response.json().catch(() => ({}))) as {
			error?: string;
			label?: { id: string };
		};
		setPending(false);
		if (!response.ok || !body.label) {
			setError(body.error || "The label could not be saved.");
			return;
		}
		onCreated(`/settings/labels`);
	}

	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
			<div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
				<h2 className="text-base font-semibold">
					{mode === "conversation"
						? "New conversation"
						: mode === "view"
							? "New view"
							: "New label"}
				</h2>
				<div className="mt-4 space-y-3">
					{mode === "conversation" ? (
						<>
							<input
								value={email}
								onChange={(event) => setEmail(event.target.value)}
								placeholder="Customer email"
								className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none"
							/>
							<input
								value={name}
								onChange={(event) => setName(event.target.value)}
								placeholder="Customer name"
								className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none"
							/>
							<select
								value={category}
								onChange={(event) => setCategory(event.target.value)}
								className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none">
								{VIEW_CATEGORIES.filter((item) => item !== "any").map((item) => (
									<option key={item} value={item}>
										{CATEGORY_LABELS[item]}
									</option>
								))}
							</select>
							<textarea
								value={message}
								onChange={(event) => setMessage(event.target.value)}
								placeholder="Message"
								rows={4}
								className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none"
							/>
						</>
					) : null}
					{mode === "view" ? (
						<input
							value={viewName}
							onChange={(event) => setViewName(event.target.value)}
							placeholder="View name"
							className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none"
						/>
					) : null}
					{mode === "label" ? (
						<input
							value={labelName}
							onChange={(event) => setLabelName(event.target.value)}
							placeholder="Label name"
							className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none"
						/>
					) : null}
					{error ? <p className="text-sm text-red-600">{error}</p> : null}
				</div>
				<div className="mt-4 flex justify-end gap-2">
					<button
						type="button"
						onClick={onClose}
						className="rounded-full px-3 py-1.5 text-sm text-zinc-600">
						Cancel
					</button>
					<button
						type="button"
						disabled={pending}
						onClick={() => void submit()}
						className="rounded-full bg-black px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60">
						{pending ? "Saving" : "Create"}
					</button>
				</div>
			</div>
		</div>
	);
}

function SettingsMenu({
	collapsed,
	isAdmin,
	pathname,
	show,
	onBack,
}: {
	collapsed: boolean;
	isAdmin: boolean;
	pathname: string;
	show: (label: string) => boolean;
	onBack: () => void;
}) {
	const [settingsQuery, setSettingsQuery] = useState("");
	const needle = settingsQuery.trim().toLowerCase();
	return (
		<>
			<button
				type="button"
				aria-label="Back to app"
				className="mb-2 flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-medium hover:bg-black/5"
				onClick={(event) => {
					event.stopPropagation();
					onBack();
				}}>
				<ChevronLeft className="h-4 w-4 shrink-0" />
				{collapsed ? null : <span>Back to app</span>}
			</button>
			{collapsed ? null : (
				<input
					value={settingsQuery}
					onChange={(event) => setSettingsQuery(event.target.value)}
					placeholder="Search settings"
					className="mb-2 w-full rounded-md border border-zinc-300 bg-surface px-2.5 py-1.5 text-[13px] text-foreground outline-none focus:ring-1 focus:ring-accent"
				/>
			)}
			{SETTINGS_GROUPS.map((group) => {
				const items = group.items.filter(
					(item) =>
						(isAdmin || !item.admin) &&
						show(item.label) &&
						(!needle || item.label.toLowerCase().includes(needle)),
				);
				if (items.length === 0) return null;
				return (
					<Group key={group.label} label={group.label} collapsed={collapsed}>
						{items.map((item) => {
							const Icon = item.icon;
							return (
								<NavLink
									key={item.href}
									href={item.href}
									label={item.label}
									hideLabel={collapsed}
									icon={<Icon className="h-3.5 w-3.5 shrink-0" />}
									neutral
									active={
										item.href === "/settings"
											? pathname === "/settings"
											: pathname === item.href ||
												pathname.startsWith(`${item.href}/`)
									}
								/>
							);
						})}
					</Group>
				);
			})}
		</>
	);
}

function NavLink({
	href,
	label,
	active,
	badge,
	dot,
	icon,
	neutral,
	hideLabel = false,
	collapsedLabel,
}: {
	href: string;
	label: string;
	active?: boolean;
	badge?: string;
	dot?: boolean;
	icon?: ReactNode;
	neutral?: boolean;
	hideLabel?: boolean;
	collapsedLabel?: string;
}) {
	const selected = neutral
		? "bg-zinc-200/80 font-medium text-zinc-900"
		: "bg-accent-soft font-medium text-accent";
	return (
		<Link
			href={href}
			aria-label={hideLabel ? label : undefined}
			title={hideLabel ? label : undefined}
			className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] ${hideLabel ? "justify-center" : ""} ${active ? selected : "hover:bg-black/5"}`}>
			{icon}
			{hideLabel && collapsedLabel ? (
				<span aria-hidden className="text-[12px] font-semibold leading-none">
					{collapsedLabel}
				</span>
			) : null}
			{dot && !hideLabel ? (
				<span className="h-2 w-2 rounded-full bg-emerald-500" />
			) : null}
			{hideLabel ? null : (
				<span className="min-w-0 flex-1 truncate">{label}</span>
			)}
			{hideLabel || !badge ? null : (
				<span className="text-[11px] text-[#6B7280]">{badge}</span>
			)}
		</Link>
	);
}

function Group({
	label,
	collapsed,
	children,
}: {
	label: string;
	collapsed: boolean;
	children: ReactNode;
}) {
	if (collapsed) return <div className="pt-2">{children}</div>;
	return (
		<div className="pt-3">
			<p className="px-2 pb-1 text-[11px] font-medium text-[#6B7280]">
				{label}
			</p>
			{children}
		</div>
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
					className="flex min-w-0 flex-1 items-center gap-1 px-2 pb-1 text-[11px] font-medium text-[#6B7280]"
					onClick={onToggle}>
					<ChevronDown className={`h-3 w-3 ${open ? "" : "-rotate-90"}`} />
					{label}
				</button>
				{action}
			</div>
			{open ? children : null}
		</div>
	);
}
