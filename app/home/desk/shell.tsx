"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
	useEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import {
	Bell,
	Check,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	CircleHelp,
	LogOut,
	Plus,
	Search,
	Settings,
} from "lucide-react";
import { signOutAction } from "@/app/main/sign-out-action";
import { disconnectGmailInbox } from "@/app/settings/inbox-actions";
import { UserMenu } from "./user-menu";
import { switchWorkspace } from "@/app/ticket-queue/shell/switch-workspace";
import { SETTINGS_GROUPS } from "@/app/settings/settings-nav";
import type { DeskData } from "@/lib/analytics/desk-types";

const SETTINGS_RETURN_KEY = "puffin-settings-return";

type ShellProps = {
	desk: DeskData;
	mode: "helpdesk" | "marketing";
	active: string;
	title: string;
	actions?: ReactNode;
	children: ReactNode;
	fullScreen?: boolean;
	onFullScreen?: (value: boolean) => void;
	/** Fill the content area edge to edge, for queues and other full-height tools. */
	fill?: boolean;
	/** The inbox panel has its own title, so the page header can stay hidden. */
	showHeader?: boolean;
	inboxChannel?: "" | "gmail" | "contact-form";
};

const MARKETING = [
	{ href: "/marketing/get-started", label: "Get started", badge: "0/5" },
	{ href: "/marketing/overview", label: "Overview" },
];
const MESSAGING = [
	{ href: "/marketing/order-updates", label: "Order updates" },
	{ href: "/marketing/campaigns", label: "Campaigns" },
	{ href: "/marketing/flows", label: "Flows" },
];
const AUDIENCE = [
	{ href: "/marketing/contacts", label: "Contacts" },
	{ href: "/marketing/segments", label: "Segments" },
	{ href: "/marketing/grow", label: "Grow" },
];

export function HelpdeskShell({
	desk,
	mode,
	active,
	title,
	actions,
	children,
	fullScreen = false,
	onFullScreen,
	fill = false,
	showHeader = true,
	inboxChannel = "",
}: ShellProps) {
	const router = useRouter();
	const pathname = usePathname();
	const settingsOpen =
		pathname === "/settings" ||
		pathname.startsWith("/settings/") ||
		pathname === "/integrations" ||
		pathname.startsWith("/integrations/");
	const [collapsed, setCollapsed] = useState(false);
	const [mobileOpen, setMobileOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [searching, setSearching] = useState(false);
	const [accountOpen, setAccountOpen] = useState(false);
	const [switchOpen, setSwitchOpen] = useState(false);
	const [accountQuery, setAccountQuery] = useState("");
	const [createOpen, setCreateOpen] = useState(false);
	const [groups, setGroups] = useState({ tools: true, views: true, inboxes: true, labels: true, reasons: true });
	const [notice, setNotice] = useState<"bell" | "help" | null>(null);
	const [userMenuOpen, setUserMenuOpen] = useState(false);
	const accountRef = useRef<HTMLDivElement>(null);
	const createRef = useRef<HTMLDivElement>(null);
	const userMenuRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		function open() {
			setMobileOpen(true);
		}
		window.addEventListener("puffin:open-sidebar", open);
		return () => window.removeEventListener("puffin:open-sidebar", open);
	}, []);

	useEffect(() => {
		function close(event: MouseEvent) {
			if (!accountRef.current?.contains(event.target as Node)) {
				setAccountOpen(false);
				setSwitchOpen(false);
			}
			if (!createRef.current?.contains(event.target as Node)) setCreateOpen(false);
			if (!userMenuRef.current?.contains(event.target as Node)) setUserMenuOpen(false);
		}
		document.addEventListener("mousedown", close);
		return () => document.removeEventListener("mousedown", close);
	}, []);

	const hidden = fullScreen;
	const width = collapsed ? "w-[72px]" : "w-60";
	const show = (label: string) => label.toLowerCase().includes(query.trim().toLowerCase());
	const accounts = desk.workspaces.filter((workspace) =>
		`${workspace.name} ${workspace.id}`.toLowerCase().includes(accountQuery.trim().toLowerCase()),
	);

	function openSettings() {
		if (!settingsOpen) {
			try {
				sessionStorage.setItem(SETTINGS_RETURN_KEY, `${pathname}${window.location.search}`);
			} catch {
				// Private mode can block storage; back still returns home.
			}
		}
		router.push("/settings");
	}

	function closeSettings() {
		let back = "/home";
		try {
			const stored = sessionStorage.getItem(SETTINGS_RETURN_KEY);
			sessionStorage.removeItem(SETTINGS_RETURN_KEY);
			if (
				stored &&
				stored.startsWith("/") &&
				!stored.startsWith("/settings") &&
				!stored.startsWith("/integrations")
			) {
				back = stored;
			}
		} catch {
			// Fall back to home.
		}
		router.push(back);
	}

	return (
		<div className="hd flex h-dvh overflow-hidden bg-[var(--hd-page)] text-[var(--hd-text)]">
			{hidden || !mobileOpen ? null : (
				<button
					type="button"
					aria-label="Close menu"
					className="fixed inset-0 z-40 bg-black/30 lg:hidden"
					onClick={() => setMobileOpen(false)}
				/>
			)}
			{hidden ? null : (
				<div className="flex shrink-0 flex-col py-2 pl-2 max-lg:contents">
				<aside className={`${width} flex min-h-0 flex-1 flex-col rounded-2xl border border-zinc-200 bg-[#F2F2F2] text-[13px] shadow-[0_1px_2px_rgba(24,24,27,0.04)] max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:w-60 max-lg:rounded-none max-lg:rounded-r-2xl max-lg:shadow-xl ${mobileOpen ? "max-lg:translate-x-0" : "max-lg:-translate-x-full"}`}>
					<div className={`flex items-center gap-1 px-2 py-2 ${collapsed ? "flex-col" : ""}`}>
						<div ref={accountRef} className="relative min-w-0 flex-1">
							<button
								type="button"
								className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-black/5"
								onClick={() => setAccountOpen((open) => !open)}>
								<Image src="/puffin.jpg" alt="" width={28} height={28} className="h-7 w-7 shrink-0 rounded-md object-cover" />
								{collapsed ? null : (
									<>
										<span className="min-w-0 flex-1 truncate text-left text-sm font-semibold">{desk.accountName}</span>
										<ChevronDown className="h-4 w-4 shrink-0 text-[#6B7280]" />
									</>
								)}
							</button>
							{accountOpen ? (
								<div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-xl bg-white p-1 text-[13px] shadow-lg">
									<Link href="/settings" className="block rounded-lg px-3 py-2 hover:bg-[#F3F4F6]">Account settings</Link>
									<button type="button" className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-[#F3F4F6]" onClick={() => setSwitchOpen((open) => !open)}>
										Switch account <ChevronRight className="h-4 w-4" />
									</button>
									{switchOpen ? (
										<div className="mx-1 mb-1 rounded-lg border border-[#E5E7EB] p-2">
											<input
												value={accountQuery}
												onChange={(event) => setAccountQuery(event.target.value)}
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
																void switchWorkspace(workspace.id).then(() => router.push("/home"));
															}}>
															<span className="mt-0.5 w-4">{workspace.id === desk.accountId ? <Check className="h-4 w-4" /> : null}</span>
															<span>
																<span className="block font-medium">{workspace.name}</span>
																<span className="block text-[11px] text-[#6B7280]">{workspace.role} · {workspace.id.slice(0, 8)}</span>
															</span>
														</button>
													</li>
												))}
											</ul>
										</div>
									) : null}
									<button type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-[#F3F4F6]" onClick={() => router.push("/settings")}>Add new account</button>
									<form action={signOutAction}>
										<button type="submit" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 hover:bg-[#F3F4F6]">
											<LogOut className="h-4 w-4" /> Log out
										</button>
									</form>
								</div>
							) : null}
						</div>
						<div className={`flex items-center ${collapsed ? "flex-col" : ""}`}>
							<button type="button" aria-label="Search" className="rounded-md p-1.5 hover:bg-black/5" onClick={() => setSearching((open) => !open)}>
								<Search className="h-4 w-4" />
							</button>
							<div ref={createRef} className="relative">
								<button type="button" aria-label="Create" className="rounded-md p-1.5 hover:bg-black/5" onClick={() => setCreateOpen((open) => !open)}>
									<Plus className="h-4 w-4" />
								</button>
								{createOpen ? (
									<div className="absolute left-0 top-full z-30 mt-1 w-48 rounded-xl bg-white p-1 shadow-lg">
										<Link href="/main" className="block rounded-lg px-3 py-2 hover:bg-[#F3F4F6]">New conversation</Link>
										<p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-[#6B7280]">Organize</p>
										<Link href="/settings/inboxes" className="block rounded-lg px-3 py-2 hover:bg-[#F3F4F6]">New inbox</Link>
										<Link href="/main" className="block rounded-lg px-3 py-2 hover:bg-[#F3F4F6]">New view</Link>
										<Link href="/settings" className="block rounded-lg px-3 py-2 hover:bg-[#F3F4F6]">New label</Link>
									</div>
								) : null}
							</div>
							<button type="button" aria-label="Collapse sidebar" className="rounded-md p-1.5 hover:bg-black/5" onClick={() => setCollapsed((value) => !value)}>
								<ChevronLeft className={`h-4 w-4 ${collapsed ? "rotate-180" : ""}`} />
							</button>
						</div>
					</div>
					{searching && !collapsed ? (
						<div className="px-3 pb-2">
							<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" className="w-full rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-[13px] outline-none" />
						</div>
					) : null}
					<div className="px-3">
						<div className="grid grid-cols-2 rounded-full bg-[#E5E7EB] p-0.5 text-[12px] font-medium">
							<button type="button" className={`rounded-full px-2 py-1 ${mode === "helpdesk" ? "bg-white" : "text-[#6B7280]"}`} onClick={() => router.push("/home")}>Helpdesk</button>
							<button type="button" className={`rounded-full px-2 py-1 ${mode === "marketing" ? "bg-white" : "text-[#6B7280]"}`} onClick={() => router.push("/marketing/get-started")}>Marketing</button>
						</div>
					</div>
					<nav className="mt-3 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3" onClick={() => setMobileOpen(false)}>
						{settingsOpen ? (
							<SettingsMenu
								collapsed={collapsed}
								isAdmin={desk.user.role === "Administrator"}
								pathname={pathname}
								show={show}
								onBack={closeSettings}
							/>
						) : mode === "marketing" ? (
							<>
								{MARKETING.filter((item) => show(item.label)).map((item) => (
									<NavLink key={item.href} href={item.href} label={collapsed ? item.label.slice(0, 1) : item.label} active={active === item.href} badge={item.badge} />
								))}
								<Group label="Messaging" collapsed={collapsed}>
									{MESSAGING.filter((item) => show(item.label)).map((item) => (
										<NavLink key={item.href} href={item.href} label={collapsed ? item.label.slice(0, 1) : item.label} active={active === item.href} />
									))}
								</Group>
								<Group label="Audience" collapsed={collapsed}>
									{AUDIENCE.filter((item) => show(item.label)).map((item) => (
										<NavLink key={item.href} href={item.href} label={collapsed ? item.label.slice(0, 1) : item.label} active={active === item.href} />
									))}
								</Group>
								<NavLink href="/marketing/library" label={collapsed ? "L" : "Library"} active={active === "/marketing/library"} />
								<NavLink href="/marketing/settings" label={collapsed ? "S" : "Settings"} active={active === "/marketing/settings"} />
							</>
						) : (
							<>
								{show("Getting started") ? (
									<NavLink href="/onboarding/getting-started" label={collapsed ? "G" : "Getting started"} active={active === "getting-started"} badge={collapsed ? undefined : `${desk.onboarding.done}/${desk.onboarding.total}`} />
								) : null}
								{show("Home") ? <NavLink href="/home" label={collapsed ? "H" : "Home"} active={active === "home"} /> : null}
								{show("All conversations") ? <NavLink href="/main?view=open" label={collapsed ? "A" : "All conversations"} active={(active === "conversations" || active === "open") && !inboxChannel} /> : null}
								{show("Comments") ? <NavLink href="/main?board=comments" label={collapsed ? "C" : "Comments"} active={active === "comments"} /> : null}
								{show("Spam") ? <NavLink href="/main?view=spam" label={collapsed ? "S" : "Spam"} active={active === "spam"} /> : null}
								<Folder label="Tools" open={groups.tools} collapsed={collapsed} onToggle={() => setGroups((g) => ({ ...g, tools: !g.tools }))}>
									<NavLink href="/settings/guidance" label={collapsed ? "AI" : "AI agent"} dot active={active === "ai-agent"} />
									<NavLink href="/support" label={collapsed ? "P" : "Customer portal"} active={active === "portal"} />
									<NavLink href="/metrics" label={collapsed ? "R" : "Reports"} active={active === "metrics"} />
									<NavLink href="/customers" label={collapsed ? "Cu" : "Customers"} active={active === "customers"} />
								</Folder>
								<Folder label="Views" open={groups.views} collapsed={collapsed} onToggle={() => setGroups((g) => ({ ...g, views: !g.views }))}>
									<NavLink href="/settings/guidance" label="AI agent" active={active === "ai-agent"} />
									<NavLink href="/main?view=open" label="Open tickets" active={active === "open" || active === "conversations"} />
									<NavLink href="/main?view=snoozed" label="Pending" active={active === "pending"} />
									<NavLink href="/main?view=closed" label="Resolved tickets" active={active === "resolved"} />
								</Folder>
								<Folder
									label="Inboxes"
									open={groups.inboxes}
									collapsed={collapsed}
									onToggle={() => setGroups((g) => ({ ...g, inboxes: !g.inboxes }))}
									action={
										<Link href="/settings/inboxes" aria-label="New inbox" className="rounded-md p-1 text-[#6B7280] hover:bg-black/5">
											<Plus className="h-3.5 w-3.5" />
										</Link>
									}>
									{desk.gmailMailbox && show(desk.gmailMailbox) ? (
										collapsed ? (
											<NavLink href="/main?view=open&channel=gmail" label="G" active={inboxChannel === "gmail"} />
										) : (
											<div className="flex items-center">
												<Link
													href="/main?view=open&channel=gmail"
													className={`min-w-0 flex-1 truncate rounded-lg px-2 py-1.5 ${inboxChannel === "gmail" ? "bg-accent-soft font-medium text-accent" : "hover:bg-black/5"}`}>
													{desk.gmailMailbox}
												</Link>
												<form
													action={disconnectGmailInbox}
													onSubmit={(event) => {
														if (!window.confirm(`Log out of ${desk.gmailMailbox}?`)) {
															event.preventDefault();
														}
													}}>
													<button
														type="submit"
														aria-label={`Log out of ${desk.gmailMailbox}`}
														className="rounded-md p-1 text-[#6B7280] hover:bg-black/5">
														<LogOut className="h-3.5 w-3.5" />
													</button>
												</form>
											</div>
										)
									) : null}
									{show("Contact form") ? (
										<NavLink
											href="/main?view=open&channel=contact-form"
											label={collapsed ? "Cf" : "Contact form"}
											active={inboxChannel === "contact-form"}
										/>
									) : null}
								</Folder>
								<Folder label="Labels" open={groups.labels} collapsed={collapsed} onToggle={() => setGroups((g) => ({ ...g, labels: !g.labels }))}>
									{desk.facets.labels.filter((item) => show(item.name)).map((item) => (
										<NavLink key={item.id} href="/settings" label={item.name} />
									))}
									{desk.facets.labels.length === 0 ? <p className="px-2 py-1 text-[12px] text-[#6B7280]">No labels yet</p> : null}
								</Folder>
								<Folder label="Contact reasons" open={groups.reasons} collapsed={collapsed} onToggle={() => setGroups((g) => ({ ...g, reasons: !g.reasons }))}>
									{(desk.facets.reasons.length ? desk.facets.reasons : [
										{ id: "shipping", name: "Shipping" },
										{ id: "returns", name: "Returns & exchanges" },
										{ id: "product", name: "Product question" },
										{ id: "order", name: "Order issue" },
										{ id: "billing", name: "Billing & payments" },
										{ id: "subscription", name: "Subscription" },
									]).filter((item) => show(item.name)).map((item) => (
										<NavLink key={item.id} href="/settings/reasons" label={item.name} />
									))}
								</Folder>
							</>
						)}
					</nav>
					<div className="border-t border-black/5 p-3">
						{collapsed ? null : (
							<div className="mb-3 flex items-center justify-between text-[12px]">
								<span className="rounded-full bg-white px-2 py-0.5 font-medium">Free</span>
								<span className="text-[#6B7280]">{desk.usagePct}% used</span>
							</div>
						)}
						<div ref={userMenuRef} className={`relative flex items-center gap-1 ${collapsed ? "flex-col" : ""}`}>
						<button
							type="button"
							aria-haspopup="menu"
							aria-expanded={userMenuOpen}
							onClick={() => setUserMenuOpen((open) => !open)}
							className={`flex min-w-0 items-center gap-2 rounded-lg bg-white text-left ${collapsed ? "justify-center p-1.5" : "flex-1 px-2 py-1.5"}`}>
							<span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F2F2F2] text-sm font-semibold">
								{(desk.user.name || "U").slice(0, 1).toUpperCase()}
								<span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500" />
							</span>
							{collapsed ? null : (
								<span className="min-w-0 flex-1">
									<span className="block truncate text-sm font-medium">{desk.user.name}</span>
									<span className="block text-[11px] text-[#6B7280]">{desk.user.role}</span>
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
								onClose={() => setUserMenuOpen(false)}
							/>
						) : null}
						<div className={`flex shrink-0 items-center ${collapsed ? "flex-col" : ""} gap-0.5`}>
							<button type="button" aria-label="Notifications" className="rounded-md p-1 hover:bg-black/5" onClick={() => setNotice(notice === "bell" ? null : "bell")}>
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
							<button type="button" aria-label="Help" className="rounded-md p-1 hover:bg-black/5" onClick={() => setNotice(notice === "help" ? null : "help")}>
								<CircleHelp className="h-4 w-4" />
							</button>
						</div>
						</div>
						{notice ? (
							<p className="mt-2 rounded-lg bg-white px-2 py-1.5 text-[12px] text-[#52525B]">
								{notice === "bell" ? "No new notifications." : "Open Getting started to finish setting up this desk."}
							</p>
						) : null}
					</div>
				</aside>
				</div>
			)}
			<div className="flex min-w-0 flex-1 flex-col">
				{showHeader ? <header className="flex h-14 shrink-0 items-center justify-between gap-3 bg-[var(--hd-page)] px-5">
					<h1 className="truncate text-lg font-semibold">{title}</h1>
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
				</header> : null}
				<div className={fill ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" : "min-h-0 flex-1 overflow-auto"}>{children}</div>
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
	return (
		<>
			<button
				type="button"
				aria-label="Back"
				className="mb-1 flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 font-medium hover:bg-black/5"
				onClick={(event) => {
					event.stopPropagation();
					onBack();
				}}>
				<ChevronLeft className="h-4 w-4 shrink-0" />
				{collapsed ? null : <span>Settings</span>}
			</button>
			{SETTINGS_GROUPS.map((group) => {
				const items = group.items.filter((item) => (isAdmin || !item.admin) && show(item.label));
				if (items.length === 0) return null;
				return (
					<Group key={group.label} label={group.label} collapsed={collapsed}>
						{items.map((item) => (
							<NavLink
								key={item.href}
								href={item.href}
								label={collapsed ? item.label.slice(0, 1) : item.label}
								active={item.href === "/settings" ? pathname === "/settings" : pathname === item.href || pathname.startsWith(`${item.href}/`)}
							/>
						))}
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
}: {
	href: string;
	label: string;
	active?: boolean;
	badge?: string;
	dot?: boolean;
}) {
	return (
		<Link href={href} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${active ? "bg-accent-soft font-medium text-accent" : "hover:bg-black/5"}`}>
			{dot ? <span className="h-2 w-2 rounded-full bg-emerald-500" /> : null}
			<span className="min-w-0 flex-1 truncate">{label}</span>
			{badge ? <span className="text-[11px] text-[#6B7280]">{badge}</span> : null}
		</Link>
	);
}

function Group({ label, collapsed, children }: { label: string; collapsed: boolean; children: ReactNode }) {
	if (collapsed) return <div className="pt-2">{children}</div>;
	return (
		<div className="pt-3">
			<p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-[#6B7280]">{label}</p>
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
				<button type="button" className="flex min-w-0 flex-1 items-center gap-1 px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-[#6B7280]" onClick={onToggle}>
					<ChevronDown className={`h-3 w-3 ${open ? "" : "-rotate-90"}`} />
					{label}
				</button>
				{action}
			</div>
			{open ? children : null}
		</div>
	);
}
