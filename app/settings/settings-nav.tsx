"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const GROUPS = [
	{
		label: "Account",
		items: [
			{ href: "/settings", label: "Getting started", admin: false },
			{ href: "/settings/profile", label: "Profile", admin: false },
			{ href: "/settings/store", label: "Store", admin: false },
		],
	},
	{
		label: "Team",
		items: [{ href: "/settings/agents", label: "Agents", admin: true }],
	},
	{
		label: "Channels",
		items: [
			{ href: "/settings/inboxes", label: "Inboxes", admin: false },
			{ href: "/settings/channels", label: "Channels", admin: true },
		],
	},
	{
		label: "Conversation",
		items: [
			{ href: "/settings/reasons", label: "Contact reasons", admin: false },
			{ href: "/settings/macros", label: "Macros", admin: false },
		],
	},
	{
		label: "Guidance",
		items: [{ href: "/settings/guidance", label: "Playbook", admin: false }],
	},
	{
		label: "Automation",
		items: [
			{ href: "/settings/automations", label: "Automation rules", admin: true },
			{ href: "/settings/assignment-rules", label: "Assignment rules", admin: true },
		],
	},
];

export function SettingsNav({ isAdmin }: { isAdmin: boolean }) {
	const pathname = usePathname();

	const groups = GROUPS.map((group) => ({
		...group,
		items: group.items.filter((item) => isAdmin || !item.admin),
	})).filter((group) => group.items.length > 0);

	return (
		<nav aria-label="Settings" className="flex gap-1 overflow-x-auto px-4 py-3 lg:block lg:w-52 lg:shrink-0 lg:overflow-visible lg:px-0 lg:py-0">
			{groups.map((group) => (
				<div key={group.label} className="lg:mb-5">
					<p className="mb-1 hidden px-2 text-[11px] font-medium uppercase tracking-wide text-zinc-400 lg:block">
						{group.label}
					</p>
					<ul className="flex gap-1 lg:block">
						{group.items.map((item) => {
							const active =
								item.href === "/settings"
									? pathname === "/settings"
									: pathname === item.href || pathname.startsWith(`${item.href}/`);
							return (
								<li key={item.href}>
									<Link
										href={item.href}
										aria-current={active ? "page" : undefined}
										className={`block whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
											active
												? "bg-zinc-100 text-foreground"
												: "text-zinc-600 hover:bg-zinc-50 hover:text-foreground"
										}`}>
										{item.label}
									</Link>
								</li>
							);
						})}
					</ul>
				</div>
			))}
		</nav>
	);
}
