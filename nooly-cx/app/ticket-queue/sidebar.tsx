"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const SIDEBAR_COLLAPSED_KEY = "nooly-sidebar-collapsed";

type NavItem = {
	label: string;
	href: string;
	icon: (props: { className?: string }) => React.ReactNode;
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

function ArchiveIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<rect
				x="2"
				y="3"
				width="12"
				height="3"
				rx="0.8"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<path
				d="M3 6.5V11.5C3 12.05 3.45 12.5 4 12.5H12C12.55 12.5 13 12.05 13 11.5V6.5"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<path
				d="M6.5 9H9.5"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function PatternIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<circle
				cx="4.5"
				cy="4.5"
				r="1.6"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<circle
				cx="11.5"
				cy="4.5"
				r="1.6"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<circle
				cx="4.5"
				cy="11.5"
				r="1.6"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<circle
				cx="11.5"
				cy="11.5"
				r="1.6"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<path
				d="M6 5.5L10 10M10 6L6 10"
				stroke="currentColor"
				strokeWidth="1.2"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function ConnectionsIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M6.5 9.5L9.5 6.5M6.8 4.3L7.8 3.3C8.7 2.4 10.2 2.4 11.1 3.3C12 4.2 12 5.7 11.1 6.6L10.1 7.6M9.2 11.7L8.2 12.7C7.3 13.6 5.8 13.6 4.9 12.7C4 11.8 4 10.3 4.9 9.4L5.9 8.4"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
				strokeLinejoin="round"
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

// TODO: point these at your real routes.
const NAV_ITEMS: NavItem[] = [
	{ label: "Queue", href: "/main", icon: InboxIcon },
	{ label: "Resolved", href: "/resolved", icon: ArchiveIcon },
	{ label: "Patterns", href: "/patterns", icon: PatternIcon },
	{ label: "Connections", href: "/connections", icon: ConnectionsIcon },
	{ label: "Settings", href: "/settings", icon: SettingsIcon },
];

type SidebarProps = {
	/** Which nav item to highlight as active. Defaults to "Queue". */
	activeLabel?: string;
};

export function Sidebar({ activeLabel = "Queue" }: SidebarProps) {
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
				{NAV_ITEMS.map(({ label, href, icon: Icon }) => {
					const isActive = label === activeLabel;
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
