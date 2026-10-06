"use client";

import { useTheme } from "@/app/theme-provider";
import { MoonIcon, SunIcon } from "../_shared/icons";

type ThemeToggleProps = {
	collapsed?: boolean;
};

export function ThemeToggle({ collapsed = false }: ThemeToggleProps) {
	const { theme, setTheme } = useTheme();
	const isDark = theme === "dark";

	if (collapsed) {
		return (
			<button
				type="button"
				onClick={() => setTheme(isDark ? "light" : "dark")}
				aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
				title={isDark ? "Light mode" : "Dark mode"}
				className="flex w-full items-center justify-center rounded-md py-2 text-zinc-500 transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.06]">
				{isDark ? (
					<MoonIcon className="h-4 w-4" />
				) : (
					<SunIcon className="h-4 w-4" />
				)}
			</button>
		);
	}

	return (
		<div className="mt-1 flex items-center justify-between gap-2 rounded-md py-[5px] pl-[22px] pr-2">
			<span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-foreground/90">
				{isDark ? (
					<MoonIcon className="h-4 w-4 shrink-0 text-zinc-500" />
				) : (
					<SunIcon className="h-4 w-4 shrink-0 text-zinc-500" />
				)}
				<span className="truncate">Appearance</span>
			</span>
			<div
				role="group"
				aria-label="Color theme"
				className="flex shrink-0 rounded-md border border-zinc-200 bg-surface p-0.5">
				<button
					type="button"
					aria-pressed={!isDark}
					onClick={() => setTheme("light")}
					className={`rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
						isDark
							? "text-zinc-400 hover:text-foreground"
							: "bg-accent-soft text-accent"
					}`}>
					Light
				</button>
				<button
					type="button"
					aria-pressed={isDark}
					onClick={() => setTheme("dark")}
					className={`rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
						isDark
							? "bg-accent-soft text-accent"
							: "text-zinc-400 hover:text-foreground"
					}`}>
					Dark
				</button>
			</div>
		</div>
	);
}
