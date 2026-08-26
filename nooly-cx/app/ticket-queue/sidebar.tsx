"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { TicketView } from "./queue-types";

const SIDEBAR_COLLAPSED_KEY = "nooly-sidebar-collapsed";

type NavItem = {
	label: string;
	href: string;
	icon: (props: { className?: string }) => React.ReactNode;
	view?: TicketView | "settings" | "create-order";
};

function InboxIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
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

function SnoozedIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M13 10.5A5.5 5.5 0 0 1 6.5 4 5.5 5.5 0 1 0 13 10.5Z"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

function ClosedIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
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

function SpamIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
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
function TrashIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<rect
				x="4"
				y="6"
				width="8"
				height="6"
				rx="1"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<path
				d="M6.5 7.5V11"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
			<path
				d="M9.5 7.5V11"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
			<path
				d="M3 6H13"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
			<path
				d="M6 4H10"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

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

const NAV_ITEMS: NavItem[] = [
	{ label: "Open", href: "/main?view=open", icon: InboxIcon, view: "open" },
	{ label: "Snoozed", href: "/main?view=snoozed", icon: SnoozedIcon, view: "snoozed" },
	{ label: "Closed", href: "/main?view=closed", icon: ClosedIcon, view: "closed" },
	{ label: "Spam", href: "/main?view=spam", icon: SpamIcon, view: "spam" },
	{ label: "Trash", href: "/main?view=trash", icon: TrashIcon, view: "trash" },
	{ label: "Create order", href: "/create-order", icon: CreateOrderIcon, view: "create-order" },
	{ label: "Settings", href: "/settings", icon: SettingsIcon, view: "settings" },
];

type SidebarProps = {
	activeView?: TicketView | "settings" | "create-order";
};

export function Sidebar({ activeView = "open" }: SidebarProps) {
	const [collapsed, setCollapsed] = useState(false);

	useEffect(() => {
		try {
			setCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true");
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
	}, []);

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

	return (
		<aside
			className={`flex h-full shrink-0 flex-col bg-[#f2f3ef] transition-[width] duration-200 ${
				collapsed ? "w-14" : "w-56"
			}`}>
			<div
				className={`flex py-4 ${
					collapsed
						? "flex-col items-center gap-1 px-2"
						: "items-center gap-2 px-4"
				}`}>
				<span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#F5D949] text-sm font-bold text-black">
					N
				</span>
				<button
					type="button"
					onClick={toggleCollapsed}
					aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
					title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
					className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/60 hover:text-black">
					<CollapseIcon collapsed={collapsed} className="h-4 w-4" />
				</button>
				{!collapsed && (
					<span className="truncate text-sm font-semibold text-black">
						Nooly Support
					</span>
				)}
			</div>

			<nav className="flex flex-1 flex-col gap-0.5 px-2 py-2">
				{NAV_ITEMS.map(({ label, href, icon: Icon, view }) => {
					const isActive = view === activeView;
					return (
						<Link
							key={label}
							href={href}
							title={collapsed ? label : undefined}
							className={`flex items-center rounded-lg py-2 text-[13px] font-medium transition-colors ${
								collapsed ? "justify-center px-0" : "gap-2.5 px-2.5"
							} ${
								isActive
									? "bg-white text-black"
									: "text-zinc-400 hover:bg-white/60 hover:text-black"
							}`}>
							<Icon className="h-4 w-4 shrink-0" />
							{!collapsed && <span className="truncate">{label}</span>}
						</Link>
					);
				})}
			</nav>
		</aside>
	);
}
