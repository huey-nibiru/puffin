"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
	Check,
	ChevronRight,
	Clock,
	Image as ImageIcon,
	Keyboard,
	LayoutGrid,
	LogOut,
	Monitor,
	Moon,
	PanelLeft,
	Square,
	Store,
	Sun,
	Users,
	Volume2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { SignOutButton } from "@/app/main/sign-out-button";
import { setColorTheme } from "@/app/settings/actions";
import { switchWorkspace } from "@/app/ticket-queue/shell/switch-workspace";
import { useTheme } from "@/app/theme-provider";
import { COLOR_THEMES, isColorTheme, type ColorTheme } from "@/lib/color-theme";
import {
	AUTO_OFFLINE_KEY,
	GLASS_KEY,
	PRESENCE_KEY,
	SCENE_KEY,
	SIDEBAR_MODE_KEY,
	SOUNDS_KEY,
	playInterfaceSound,
	readPref,
	writePref,
	type GlassMode,
	type Presence,
	type SceneMode,
	type SidebarMode,
} from "./desk-prefs";

type Workspace = { id: string; name: string; role: string };

const card = "rounded-[18px] bg-surface text-foreground shadow-[0_1px_2px_rgba(24,24,27,0.06),0_6px_16px_rgba(24,24,27,0.05)]";

const PRESENCE: { id: Presence; label: string; dot: string }[] = [
	{ id: "online", label: "Online", dot: "var(--foreground)" },
	{ id: "busy", label: "Busy", dot: "var(--hd-muted)" },
	{ id: "offline", label: "Offline", dot: "var(--hd-border)" },
];

export function UserMenu({
	name,
	email,
	accountId,
	accountName,
	workspaces,
	agentCount,
	onClose,
	onPresence,
}: {
	name: string;
	email: string;
	accountId: string;
	accountName: string;
	workspaces: Workspace[];
	agentCount: number;
	onClose: () => void;
	onPresence?: (presence: Presence) => void;
}) {
	const router = useRouter();
	const { theme, setTheme } = useTheme();
	const [presence, setPresence] = useState<Presence>("online");
	const [autoOffline, setAutoOffline] = useState(true);
	const [sounds, setSounds] = useState(false);
	const [sidebar, setSidebar] = useState<SidebarMode>("attached");
	const [scene, setScene] = useState<SceneMode>("gradient");
	const [glass, setGlass] = useState<GlassMode>("frosted");
	const [shortcutsOpen, setShortcutsOpen] = useState(false);
	const [colorTheme, setColor] = useState<ColorTheme>("earth");
	const [savingTheme, setSavingTheme] = useState(false);
	const [switching, setSwitching] = useState(false);

	useEffect(() => {
		const value = document.documentElement.dataset.colorTheme;
		if (value && isColorTheme(value)) setColor(value);
		const storedPresence = readPref(PRESENCE_KEY);
		if (storedPresence === "busy" || storedPresence === "offline" || storedPresence === "online") {
			setPresence(storedPresence);
		}
		setAutoOffline(readPref(AUTO_OFFLINE_KEY) !== "0");
		setSounds(readPref(SOUNDS_KEY) === "1");
		setSidebar(readPref(SIDEBAR_MODE_KEY) === "floating" ? "floating" : "attached");
		const storedScene = readPref(SCENE_KEY);
		if (storedScene === "solid" || storedScene === "none" || storedScene === "gradient") {
			setScene(storedScene);
		}
		setGlass(readPref(GLASS_KEY) === "clear" ? "clear" : "frosted");
	}, []);

	function choosePresence(next: Presence) {
		setPresence(next);
		writePref(PRESENCE_KEY, next);
		onPresence?.(next);
		playInterfaceSound();
	}

	async function chooseTheme(theme: ColorTheme) {
		const previous = colorTheme;
		setColor(theme);
		document.documentElement.dataset.colorTheme = theme;
		setSavingTheme(true);
		const result = await setColorTheme(theme);
		setSavingTheme(false);
		if (result.error) {
			setColor(previous);
			document.documentElement.dataset.colorTheme = previous;
		}
	}

	const initial = name.trim().charAt(0).toUpperCase() || "U";

	return (
		<div className="absolute bottom-full left-0 z-40 mb-2 flex w-[312px] max-h-[calc(100vh-5rem)] flex-col gap-2 overflow-y-auto rounded-[22px] bg-background p-2 text-[13px] text-foreground shadow-[0_10px_28px_rgba(24,24,27,0.18)]">
			<Link
				href="/settings/profile"
				onClick={onClose}
				className={`${card} flex items-center gap-2.5 px-3 py-2.5`}>
				<span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-sm font-semibold">
					{initial}
				</span>
				<span className="min-w-0 flex-1">
					<span className="block truncate font-semibold leading-5">{name}</span>
					{email && email !== name ? (
						<span className="block truncate text-[12px] leading-4 text-zinc-500">{email}</span>
					) : null}
				</span>
				<ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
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
								onClick={() => choosePresence(item.id)}
								className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] ${
									selected ? "bg-zinc-100 font-medium text-zinc-900" : "text-zinc-800"
								}`}>
								<span className="h-2 w-2 rounded-full" style={{ background: item.dot }} />
								{item.label}
							</button>
						);
					})}
				</div>
				<div className="flex items-center gap-2 px-2 py-1.5">
					<Clock className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1">
						<span className="block leading-5">Mark offline automatically</span>
						<span className="block text-[11px] leading-4 text-zinc-500">When inactive for 15 minutes</span>
					</span>
					<Toggle
						on={autoOffline}
						label="Mark offline automatically"
						onClick={() => {
							const next = !autoOffline;
							setAutoOffline(next);
							writePref(AUTO_OFFLINE_KEY, next ? "1" : "0");
						}}
					/>
				</div>
				<Link
					href="/settings/agents"
					onClick={onClose}
					className="flex items-center gap-2 rounded-xl px-2 py-2 hover:bg-zinc-50">
					<Users className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1">
						{agentCount} {agentCount === 1 ? "agent" : "agents"}
						{presence === "online" ? " online" : presence === "busy" ? " busy" : " offline"}
					</span>
					<span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground">
						{initial}
					</span>
					<ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
				</Link>
			</div>

			<div className={`${card} px-1.5 py-1.5`}>
				<div className="flex items-center gap-2 px-2 py-1.5">
					<Volume2 className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1">Interface sounds</span>
					<Toggle
						on={sounds}
						label="Interface sounds"
						onClick={() => {
							const next = !sounds;
							setSounds(next);
							writePref(SOUNDS_KEY, next ? "1" : "0");
							if (next) playInterfaceSound();
						}}
					/>
				</div>
				<div className="flex items-center gap-2 px-2 py-1.5">
					<Monitor className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1">Appearance</span>
					<span className="flex rounded-full bg-zinc-100 p-0.5">
						<ThemeButton label="Light" selected={theme === "light"} onClick={() => setTheme("light")}>
							<Sun className="h-3.5 w-3.5" />
						</ThemeButton>
						<ThemeButton label="Dark" selected={theme === "dark"} onClick={() => setTheme("dark")}>
							<Moon className="h-3.5 w-3.5" />
						</ThemeButton>
						<ThemeButton label="System" selected={theme === "system"} onClick={() => setTheme("system")}>
							<Monitor className="h-3.5 w-3.5" />
						</ThemeButton>
					</span>
				</div>
				<div className="flex items-center gap-2 px-2 py-1.5">
					<PanelLeft className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1">Sidebar</span>
					<span className="flex rounded-full bg-zinc-100 p-0.5 text-[12px]">
						<button
							type="button"
							aria-pressed={sidebar === "attached"}
							onClick={() => {
								setSidebar("attached");
								writePref(SIDEBAR_MODE_KEY, "attached");
							}}
							className={`rounded-full px-2.5 py-1 ${sidebar === "attached" ? "bg-surface font-medium text-foreground shadow-sm" : "text-zinc-500"}`}>
							Attached
						</button>
						<button
							type="button"
							aria-pressed={sidebar === "floating"}
							onClick={() => {
								setSidebar("floating");
								writePref(SIDEBAR_MODE_KEY, "floating");
							}}
							className={`rounded-full px-2.5 py-1 ${sidebar === "floating" ? "bg-surface font-medium text-foreground shadow-sm" : "text-zinc-500"}`}>
							Floating
						</button>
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
								disabled={savingTheme}
								onClick={() => void chooseTheme(item.id)}
								className="flex flex-col items-center gap-1">
								<span
									className={`h-7 w-7 rounded-full ${selected ? "ring-2 ring-foreground ring-offset-2 ring-offset-surface" : ""}`}
									style={{ background: item.swatch }}
								/>
								<span className={`text-[11px] leading-4 ${selected ? "font-medium text-zinc-900" : "text-zinc-500"}`}>
									{item.label}
								</span>
							</button>
						);
					})}
				</div>
				<button
					type="button"
					className="flex w-full items-center gap-2 px-2 py-2 hover:bg-zinc-50"
					onClick={() => {
						const next: SceneMode = scene === "gradient" ? "solid" : scene === "solid" ? "none" : "gradient";
						setScene(next);
						writePref(SCENE_KEY, next);
					}}>
					<ImageIcon className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1 text-left">Custom scene</span>
					<span className="flex items-center gap-1 capitalize text-zinc-500">
						{scene}
						<ChevronRight className="h-4 w-4" />
					</span>
				</button>
				<button
					type="button"
					className="flex w-full items-center gap-2 px-2 py-2 hover:bg-zinc-50"
					onClick={() => {
						const next: GlassMode = glass === "frosted" ? "clear" : "frosted";
						setGlass(next);
						writePref(GLASS_KEY, next);
					}}>
					<Square className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1 text-left">Glass</span>
					<span className="flex items-center gap-1 capitalize text-zinc-500">
						{glass}
						<ChevronRight className="h-4 w-4" />
					</span>
				</button>
				<Link
					href="/settings/profile"
					onClick={onClose}
					className="flex items-center gap-2 rounded-xl px-2 py-2 hover:bg-zinc-50">
					<LayoutGrid className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1">More in look and feel</span>
					<ChevronRight className="h-4 w-4 text-zinc-400" />
				</Link>
			</div>

			<div className={`${card} px-1.5 py-1.5`}>
				<button
					type="button"
					className="flex w-full items-center gap-2 rounded-xl px-2 py-2 hover:bg-zinc-50"
					onClick={() => setSwitching((open) => !open)}>
					<Store className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1 text-left">Switch account</span>
					<span className="flex min-w-0 items-center gap-1 text-zinc-500">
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
									className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-zinc-50"
									onClick={() => {
										void switchWorkspace(workspace.id).then(() => {
											onClose();
											router.push("/home");
										});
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
					className="flex w-full items-center gap-2 px-2 py-2 hover:bg-zinc-50"
					onClick={() => setShortcutsOpen((open) => !open)}>
					<Keyboard className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1 text-left">Keyboard shortcuts</span>
					<ChevronRight className="h-4 w-4 text-zinc-400" />
				</button>
				{shortcutsOpen ? (
					<ul className="space-y-1 px-3 pb-2 text-[12px] text-zinc-600">
						<li>⌘/Ctrl K — search the sidebar</li>
						<li>A — handle the ticket yourself</li>
						<li>E — edit the reply</li>
						<li>O — choose an action</li>
						<li>S — snooze the ticket</li>
					</ul>
				) : null}
			</div>

			<div className={`${card} px-1.5 py-1.5`}>
				<SignOutButton className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-foreground hover:bg-zinc-100">
					<LogOut className="h-4 w-4" />
					Log out
				</SignOutButton>
			</div>
		</div>
	);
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
			className={`rounded-full p-1 ${selected ? "bg-surface text-foreground shadow-sm" : "text-zinc-500"}`}>
			{children}
		</button>
	);
}

function Toggle({
	on,
	label,
	onClick,
}: {
	on: boolean;
	label: string;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={on}
			aria-label={label}
			onClick={onClick}
			className={`relative h-[26px] w-[42px] shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-zinc-300"}`}>
			<span
				className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "left-[19px]" : "left-[3px]"}`}
			/>
		</button>
	);
}
