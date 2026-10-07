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
				className="flex h-9 w-9 items-center justify-center rounded-xl text-white/75 transition-colors hover:bg-white/12 hover:text-white">
				{isDark ? (
					<MoonIcon className="h-4 w-4" />
				) : (
					<SunIcon className="h-4 w-4" />
				)}
			</button>
		);
	}

	return (
		<div className="mt-1 flex items-center justify-between gap-2 rounded-md px-2 py-[5px]">
			<span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-foreground/80">
				{isDark ? (
					<MoonIcon className="h-4 w-4 shrink-0 text-foreground/55" />
				) : (
					<SunIcon className="h-4 w-4 shrink-0 text-foreground/55" />
				)}
				<span className="truncate">Appearance</span>
			</span>
			<div
				role="group"
				aria-label="Color theme"
				className="flex shrink-0 rounded-md border border-white/50 bg-white/40 p-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-white/10 dark:bg-white/10 dark:shadow-none">
				<button
					type="button"
					aria-pressed={!isDark}
					onClick={() => setTheme("light")}
					className={`rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
						isDark
							? "text-foreground/50 hover:text-foreground"
							: "bg-white/80 text-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]"
					}`}>
					Light
				</button>
				<button
					type="button"
					aria-pressed={isDark}
					onClick={() => setTheme("dark")}
					className={`rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
						isDark
							? "bg-white/15 text-white"
							: "text-foreground/45 hover:text-foreground"
					}`}>
					Dark
				</button>
			</div>
		</div>
	);
}
