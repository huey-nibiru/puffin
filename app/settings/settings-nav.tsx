"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
	CreditCard,
	Download,
	Gift,
	Inbox,
	KeyRound,
	Languages,
	MessageCircle,
	MessageSquare,
	Palette,
	Pencil,
	Plug,
	Puzzle,
	Receipt,
	ScrollText,
	Settings,
	Shield,
	SlidersHorizontal,
	Smartphone,
	Store,
	Tag,
	User,
	Users,
	UsersRound,
	Webhook,
	Workflow,
	Zap,
	type LucideIcon,
} from "lucide-react";

export const SETTINGS_GROUPS: {
	label: string;
	items: { href: string; label: string; admin: boolean; icon: LucideIcon }[];
}[] = [
	{
		label: "Account",
		items: [
			{ href: "/settings", label: "Account settings", admin: false, icon: Settings },
			{ href: "/settings/subscription", label: "Subscription", admin: false, icon: CreditCard },
			{ href: "/settings/billing", label: "Usage and billing", admin: false, icon: Receipt },
			{ href: "/settings/refer", label: "Refer a friend", admin: false, icon: Gift },
			{ href: "/settings/store", label: "Stores", admin: false, icon: Store },
			{ href: "/settings/import", label: "Import", admin: false, icon: Download },
			{ href: "/settings/all", label: "All settings", admin: false, icon: SlidersHorizontal },
		],
	},
	{
		label: "Personal",
		items: [
			{ href: "/settings/profile", label: "Profile settings", admin: false, icon: User },
			{ href: "/settings/mcp", label: "MCP", admin: false, icon: Workflow },
			{ href: "/settings/mobile", label: "Mobile app", admin: false, icon: Smartphone },
			{ href: "/settings/appearance", label: "Look and feel", admin: false, icon: Palette },
		],
	},
	{
		label: "Team",
		items: [
			{ href: "/settings/agents", label: "Agents", admin: true, icon: Users },
			{ href: "/settings/teams", label: "Teams", admin: true, icon: UsersRound },
		],
	},
	{
		label: "Channels",
		items: [
			{ href: "/settings/inboxes", label: "Inboxes", admin: false, icon: Inbox },
			{ href: "/settings/auto-moderation", label: "Auto-moderation", admin: false, icon: Shield },
			{ href: "/settings/order-editing", label: "Order editing", admin: false, icon: Pencil },
		],
	},
	{
		label: "Conversation tools",
		items: [
			{ href: "/settings/labels", label: "Labels", admin: false, icon: Tag },
			{ href: "/settings/reasons", label: "Contact reasons", admin: false, icon: MessageCircle },
			{ href: "/settings/canned-responses", label: "Canned responses", admin: false, icon: MessageSquare },
			{ href: "/settings/guidance", label: "AI agent", admin: false, icon: Zap },
			{ href: "/settings/automations", label: "Automations", admin: false, icon: Workflow },
		],
	},
	{
		label: "Integrations",
		items: [
			{ href: "/integrations", label: "Integrations", admin: false, icon: Plug },
			{ href: "/settings/extensions", label: "Extensions", admin: false, icon: Puzzle },
			{ href: "/settings/webhooks", label: "Webhooks", admin: false, icon: Webhook },
			{ href: "/settings/tokens", label: "Integration tokens", admin: false, icon: KeyRound },
		],
	},
	{
		label: "Localization",
		items: [{ href: "/settings/translation", label: "Translation", admin: false, icon: Languages }],
	},
	{
		label: "Activity",
		items: [{ href: "/settings/audit", label: "Audit log", admin: true, icon: ScrollText }],
	},
];

function isActive(href: string, pathname: string) {
	if (href === "/settings") return pathname === "/settings";
	return pathname === href || pathname.startsWith(`${href}/`);
}

export function SettingsNav({ isAdmin }: { isAdmin: boolean }) {
	const pathname = usePathname();
	const [query, setQuery] = useState("");
	const needle = query.trim().toLowerCase();
	const groups = SETTINGS_GROUPS.map((group) => ({
		...group,
		items: group.items.filter(
			(item) =>
				(isAdmin || !item.admin) &&
				(!needle || item.label.toLowerCase().includes(needle)),
		),
	})).filter((group) => group.items.length > 0);

	return (
		<nav aria-label="Settings" className="px-3 py-3 lg:w-[220px] lg:shrink-0">
			<input
				value={query}
				onChange={(event) => setQuery(event.target.value)}
				placeholder="Search settings"
				className="mb-3 w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-[13px] outline-none focus:ring-1 focus:ring-black"
			/>
			{groups.map((group) => (
				<div key={group.label} className="mb-4">
					<p className="mb-1 px-2 text-[11px] font-medium text-zinc-400">{group.label}</p>
					<ul>
						{group.items.map((item) => {
							const active = isActive(item.href, pathname);
							const Icon = item.icon;
							return (
								<li key={item.href}>
									<Link
										href={item.href}
										aria-current={active ? "page" : undefined}
										className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] ${
											active
												? "bg-zinc-200/80 font-medium text-zinc-900"
												: "text-zinc-700 hover:bg-zinc-100"
										}`}>
										<Icon className="h-3.5 w-3.5 shrink-0" />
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
