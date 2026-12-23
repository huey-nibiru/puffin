"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { setColorTheme } from "@/app/settings/actions";
import { useTheme, type Theme } from "@/app/theme-provider";
import { COLOR_THEMES, isColorTheme, type ColorTheme } from "@/lib/color-theme";

const APPEARANCE: { id: Theme; label: string; icon: typeof Sun }[] = [
	{ id: "light", label: "Light", icon: Sun },
	{ id: "dark", label: "Dark", icon: Moon },
	{ id: "system", label: "System", icon: Monitor },
];

export function PortalTheme() {
	const { theme, setTheme } = useTheme();
	const [open, setOpen] = useState(false);
	const [colorTheme, setColor] = useState<ColorTheme>("earth");
	const [savingTheme, setSavingTheme] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const value = document.documentElement.dataset.colorTheme;
		if (value && isColorTheme(value)) setColor(value);
	}, []);

	useEffect(() => {
		if (!open) return;
		function onPointerDown(event: PointerEvent) {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") setOpen(false);
		}
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	async function chooseColor(next: ColorTheme) {
		const previous = colorTheme;
		setColor(next);
		document.documentElement.dataset.colorTheme = next;
		setSavingTheme(true);
		const result = await setColorTheme(next);
		setSavingTheme(false);
		if (result.error) {
			setColor(previous);
			document.documentElement.dataset.colorTheme = previous;
		}
	}

	const current = COLOR_THEMES.find((item) => item.id === colorTheme) ?? COLOR_THEMES[0];

	return (
		<div ref={rootRef} className="fixed bottom-4 left-4 z-40">
			{open ? (
				<div
					role="dialog"
					aria-label="Theme"
					className="mb-2 w-[220px] rounded-[18px] bg-surface p-3 text-foreground shadow-[0_1px_2px_rgba(24,24,27,0.06),0_10px_28px_rgba(24,24,27,0.14)]">
					<p className="px-1 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
						Appearance
					</p>
					<div className="mt-2 flex rounded-full bg-surface-muted p-0.5">
						{APPEARANCE.map((item) => {
							const Icon = item.icon;
							const selected = theme === item.id;
							return (
								<button
									key={item.id}
									type="button"
									aria-label={item.label}
									aria-pressed={selected}
									onClick={() => setTheme(item.id)}
									className={`flex flex-1 items-center justify-center rounded-full py-1.5 ${
										selected
											? "bg-surface text-foreground shadow-sm"
											: "text-zinc-500"
									}`}>
									<Icon className="h-3.5 w-3.5" />
								</button>
							);
						})}
					</div>
					<p className="mt-3 px-1 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
						Theme
					</p>
					<div className="mt-2 grid grid-cols-4 justify-items-center">
						{COLOR_THEMES.map((item) => {
							const selected = colorTheme === item.id;
							return (
								<button
									key={item.id}
									type="button"
									aria-label={item.label}
									aria-pressed={selected}
									disabled={savingTheme}
									onClick={() => void chooseColor(item.id)}
									className="flex flex-col items-center gap-1">
									<span
										className={`h-7 w-7 rounded-full ${
											selected
												? "ring-2 ring-foreground ring-offset-2 ring-offset-surface"
												: ""
										}`}
										style={{ background: item.swatch }}
									/>
									<span
										className={`text-[11px] leading-4 ${
											selected ? "font-medium" : "text-zinc-500"
										}`}>
										{item.label}
									</span>
								</button>
							);
						})}
					</div>
				</div>
			) : null}
			<button
				type="button"
				aria-expanded={open}
				aria-label="Change theme"
				onClick={() => setOpen((currentOpen) => !currentOpen)}
				className="flex h-11 items-center gap-2 rounded-full border border-zinc-200 bg-surface px-3 text-sm font-medium shadow-[0_1px_2px_rgba(24,24,27,0.06),0_8px_24px_rgba(48,40,80,0.08)] hover:bg-surface-muted">
				<span
					className="h-5 w-5 rounded-full"
					style={{ background: current.swatch }}
					aria-hidden="true"
				/>
				Theme
			</button>
		</div>
	);
}
