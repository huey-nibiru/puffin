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
import { signOutAction } from "@/app/main/sign-out-action";
import { setColorTheme } from "@/app/settings/actions";
import { switchWorkspace } from "@/app/ticket-queue/shell/switch-workspace";
import { useTheme } from "@/app/theme-provider";
import { COLOR_THEMES, isColorTheme, type ColorTheme } from "@/lib/color-theme";

type Workspace = { id: string; name: string; role: string };
type Presence = "online" | "busy" | "offline";
type SidebarMode = "attached" | "floating";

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
	onClose,
}: {
	name: string;
	email: string;
	accountId: string;
	accountName: string;
	workspaces: Workspace[];
	onClose: () => void;
}) {
	const router = useRouter();
	const { theme, setTheme } = useTheme();
	const [presence, setPresence] = useState<Presence>("online");
	const [autoOffline, setAutoOffline] = useState(true);
	const [sounds, setSounds] = useState(false);
	const [sidebar, setSidebar] = useState<SidebarMode>("attached");
	const [colorTheme, setColor] = useState<ColorTheme>("earth");
	const [savingTheme, setSavingTheme] = useState(false);
	const [switching, setSwitching] = useState(false);

	useEffect(() => {
		const value = document.documentElement.dataset.colorTheme;
		if (value && isColorTheme(value)) setColor(value);
	}, []);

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
								onClick={() => setPresence(item.id)}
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
					<Toggle on={autoOffline} label="Mark offline automatically" onClick={() => setAutoOffline((value) => !value)} />
				</div>
				<div className="flex items-center gap-2 rounded-xl px-2 py-2">
					<Users className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1">1 agent online</span>
					<span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground">
						{initial}
					</span>
					<ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
				</div>
			</div>

			<div className={`${card} px-1.5 py-1.5`}>
				<div className="flex items-center gap-2 px-2 py-1.5">
					<Volume2 className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1">Interface sounds</span>
					<Toggle on={sounds} label="Interface sounds" onClick={() => setSounds((value) => !value)} />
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
							onClick={() => setSidebar("attached")}
							className={`rounded-full px-2.5 py-1 ${sidebar === "attached" ? "bg-surface font-medium text-foreground shadow-sm" : "text-zinc-500"}`}>
							Attached
						</button>
						<button
							type="button"
							aria-pressed={sidebar === "floating"}
							onClick={() => setSidebar("floating")}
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
				<div className="flex items-center gap-2 px-2 py-2">
					<ImageIcon className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1">Custom scene</span>
					<span className="flex items-center gap-1 text-zinc-500">
						Gradient
						<ChevronRight className="h-4 w-4" />
					</span>
				</div>
				<div className="flex items-center gap-2 px-2 py-2">
					<Square className="h-4 w-4 shrink-0 text-zinc-700" />
					<span className="min-w-0 flex-1">Glass</span>
					<span className="flex items-center gap-1 text-zinc-500">
						Frosted
						<ChevronRight className="h-4 w-4" />
					</span>
				</div>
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
				<div className="flex items-center gap-2 px-2 py-2">
					<Keyboard className="h-4 w-4 shrink-0 text-zinc-700" />
					<span>Keyboard shortcuts</span>
				</div>
			</div>

			<form action={signOutAction} className={`${card} px-1.5 py-1.5`}>
				<button
					type="submit"
					className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-foreground hover:bg-zinc-100">
					<LogOut className="h-4 w-4" />
					Log out
				</button>
			</form>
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
