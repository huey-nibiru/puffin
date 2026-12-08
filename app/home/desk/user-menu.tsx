"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
	Check,
	ChevronRight,
	Keyboard,
	LogOut,
	Monitor,
	Moon,
	Store,
	Sun,
	Users,
} from "lucide-react";
import { formatAssigneeName } from "@/app/ticket-queue/_shared/format";
import { signOutAction } from "@/app/main/sign-out-action";
import { useTheme } from "@/app/theme-provider";
import { COLOR_THEMES, type ColorTheme } from "@/lib/color-theme";
import type { Presence, PresentAgent } from "@/lib/presence";

type Workspace = { id: string; name: string; role: string };

const card =
	"rounded-[18px] bg-white text-black shadow-[0_1px_2px_rgba(24,24,27,0.06),0_6px_16px_rgba(24,24,27,0.05)] dark:bg-neutral-950 dark:text-white";

const PRESENCE: { id: Presence; label: string; dot: string }[] = [
	{ id: "online", label: "Online", dot: "#22C55E" },
	{ id: "busy", label: "Busy", dot: "#F59E0B" },
	{ id: "offline", label: "Offline", dot: "#EF4444" },
];

export function UserMenu({
	name,
	email,
	accountId,
	accountName,
	workspaces,
	presence,
	agents,
	onPresence,
	onClose,
	onSwitch,
}: {
	name: string;
	email: string;
	accountId: string;
	accountName: string;
	workspaces: Workspace[];
	presence: Presence;
	agents: PresentAgent[];
	onPresence: (next: Presence) => void;
	onClose: () => void;
	onSwitch?: (workspaceId: string) => void;
}) {
	const { theme, setTheme, colorTheme, setColorTheme } = useTheme();
	const [switching, setSwitching] = useState(false);
	const [shortcuts, setShortcuts] = useState(false);
	const [rosterOpen, setRosterOpen] = useState(false);

	function chooseTheme(next: ColorTheme) {
		setColorTheme(next);
	}

	const initial = name.trim().charAt(0).toUpperCase() || "U";

	return (
		<div className="absolute bottom-full left-0 z-40 mb-2 flex max-h-[calc(100vh-5rem)] w-[312px] flex-col gap-2 overflow-y-auto rounded-[22px] bg-neutral-100 p-2 text-[13px] text-black shadow-[0_10px_28px_rgba(24,24,27,0.18)] dark:bg-neutral-900 dark:text-white">
			<Link
				href="/settings"
				onClick={onClose}
				className={`${card} flex items-center gap-2.5 px-3 py-2.5`}>
				<span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black text-sm font-semibold text-white dark:bg-white dark:text-black">
					{initial}
				</span>
				<span className="min-w-0 flex-1">
					<span className="block truncate font-semibold leading-5">{name}</span>
					{email && email !== name ? (
						<span className="block truncate text-[12px] leading-4 text-neutral-500">
							{email}
						</span>
					) : null}
				</span>
				<ChevronRight className="h-4 w-4 shrink-0 text-neutral-400" />
			</Link>

			<div className={`${card} px-1.5 py-1.5`}>
				<div className="flex items-center justify-between px-1.5 py-1">
					{PRESENCE.map((item) => {
						const selected = presence === item.id;
						return (
							<button
								key={item.id}
								type="button"
								aria-pressed={selected}
								onClick={() => onPresence(item.id)}
								className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] ${
									selected
										? "bg-neutral-200 font-medium text-black dark:bg-neutral-800 dark:text-white"
										: "text-neutral-700 dark:text-neutral-300"
								}`}>
								<span className="h-2 w-2 rounded-full" style={{ background: item.dot }} />
								{item.label}
							</button>
						);
					})}
				</div>
				<button
					type="button"
					aria-expanded={rosterOpen}
					onClick={() => setRosterOpen((open) => !open)}
					className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900">
					<Users className="h-4 w-4 shrink-0 text-neutral-700" />
					<span className="min-w-0 flex-1">{rosterLabel(agents)}</span>
					<span className="flex shrink-0 -space-x-1">
						{agents.slice(0, 3).map((agent) => (
							<span
								key={agent.id}
								title={formatAssigneeName(agent)}
								className="flex h-6 w-6 items-center justify-center rounded-full border border-white bg-black text-[11px] font-semibold text-white dark:border-neutral-950 dark:bg-white dark:text-black">
								{formatAssigneeName(agent).slice(0, 1).toUpperCase()}
							</span>
						))}
					</span>
					<ChevronRight
						className={`h-4 w-4 shrink-0 text-neutral-400 ${rosterOpen ? "rotate-90" : ""}`}
					/>
				</button>
				{rosterOpen ? (
					<ul className="px-1 pb-1">
						{agents.length === 0 ? (
							<li className="px-2 py-1.5 text-[12px] text-neutral-500">
								No one is checked in right now.
							</li>
						) : (
							agents.map((agent) => {
								const tone = PRESENCE.find((item) => item.id === agent.status);
								return (
									<li
										key={agent.id}
										className="flex items-center gap-2 rounded-lg px-2 py-1.5">
										<span
											className="h-2 w-2 shrink-0 rounded-full"
											style={{ background: tone?.dot ?? "#22C55E" }}
										/>
										<span className="min-w-0 flex-1 truncate">
											{formatAssigneeName(agent)}
										</span>
										<span className="text-[12px] text-neutral-500">{tone?.label}</span>
									</li>
								);
							})
						)}
					</ul>
				) : null}
			</div>

			<div className={`${card} px-1.5 py-1.5`}>
				<div className="flex items-center gap-2 px-2 py-1.5">
					<Monitor className="h-4 w-4 shrink-0 text-neutral-700" />
					<span className="min-w-0 flex-1">Appearance</span>
					<span className="flex rounded-full bg-neutral-200 p-0.5 dark:bg-neutral-800">
						<ThemeButton
							label="Light"
							selected={theme === "light"}
							onClick={() => setTheme("light")}>
							<Sun className="h-3.5 w-3.5" />
						</ThemeButton>
						<ThemeButton
							label="Dark"
							selected={theme === "dark"}
							onClick={() => setTheme("dark")}>
							<Moon className="h-3.5 w-3.5" />
						</ThemeButton>
						<ThemeButton
							label="System"
							selected={theme === "system"}
							onClick={() => setTheme("system")}>
							<Monitor className="h-3.5 w-3.5" />
						</ThemeButton>
					</span>
				</div>
				<div className="grid grid-cols-4 justify-items-center px-2 py-2">
					{COLOR_THEMES.map((item) => {
						const selected = colorTheme === item.id;
						return (
							<button
								key={item.id}
								type="button"
								aria-label={item.label}
								aria-pressed={selected}
								onClick={() => chooseTheme(item.id)}
								className="flex flex-col items-center gap-1">
								<span
									className={`h-7 w-7 rounded-full ${
										selected ? "ring-2 ring-black ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-neutral-950" : ""
									}`}
									style={{ background: item.swatch }}
								/>
								<span
									className={`text-[11px] leading-4 ${
										selected ? "font-medium text-black dark:text-white" : "text-neutral-500"
									}`}>
									{item.label}
								</span>
							</button>
						);
					})}
				</div>
			</div>

			<div className={`${card} px-1.5 py-1.5`}>
				<button
					type="button"
					className="flex w-full items-center gap-2 rounded-xl px-2 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-900"
					onClick={() => setSwitching((open) => !open)}>
					<Store className="h-4 w-4 shrink-0 text-neutral-700" />
					<span className="min-w-0 flex-1 text-left">Switch account</span>
					<span className="flex min-w-0 items-center gap-1 text-neutral-500">
						<span className="max-w-[7.5rem] truncate">{accountName}</span>
						<ChevronRight className="h-4 w-4 shrink-0" />
					</span>
				</button>
				{switching ? (
					<ul className="max-h-36 overflow-auto px-1 pb-1">
						{workspaces.map((workspace) => (
							<li key={workspace.id}>
								<button
									type="button"
									className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900"
									onClick={() => {
										if (!onSwitch || workspace.id === accountId) return;
										onSwitch(workspace.id);
										onClose();
									}}>
									<span className="w-4">
										{workspace.id === accountId ? <Check className="h-4 w-4" /> : null}
									</span>
									<span className="min-w-0 flex-1 truncate">{workspace.name}</span>
								</button>
							</li>
						))}
					</ul>
				) : null}
				<button
					type="button"
					className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900"
					onClick={() => setShortcuts((open) => !open)}>
					<Keyboard className="h-4 w-4 shrink-0 text-neutral-700" />
					<span>Keyboard shortcuts</span>
				</button>
				{shortcuts ? (
					<p className="px-2 pb-2 text-[12px] text-neutral-500">
						Shortcut list is kept on this menu. No extra keys are assigned.
					</p>
				) : null}
			</div>

			<form action={signOutAction} className={`${card} px-1.5 py-1.5`}>
				<button
					type="submit"
					className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-[#E11D48] hover:bg-rose-50">
					<LogOut className="h-4 w-4" />
					Log out
				</button>
			</form>
		</div>
	);
}

function rosterLabel(agents: PresentAgent[]) {
	const online = agents.filter((agent) => agent.status === "online").length;
	const busy = agents.filter((agent) => agent.status === "busy").length;
	if (online === 0 && busy === 0) return "No agents online";
	if (online === 1 && busy === 0) return "1 agent online";
	if (online === 0 && busy === 1) return "1 agent busy";
	if (busy === 0) return `${online} agents online`;
	if (online === 0) return `${busy} agents busy`;
	return `${online} online, ${busy} busy`;
}

function ThemeButton({
	label,
	selected,
	onClick,
	children,
}: {
	label: string;
	selected: boolean;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			aria-label={label}
			aria-pressed={selected}
			onClick={onClick}
			className={`rounded-full p-1 ${
				selected ? "bg-white text-black shadow-sm dark:bg-black dark:text-white" : "text-neutral-500"
			}`}>
			{children}
		</button>
	);
}

