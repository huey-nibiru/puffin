"use client";

import { useState } from "react";
import { COLOR_THEMES, type ColorTheme } from "@/lib/color-theme";
import { setColorTheme } from "./actions";

export function ColorThemePicker({ current }: { current: ColorTheme }) {
	const [selected, setSelected] = useState(current);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function choose(theme: ColorTheme) {
		const previous = selected;
		setSelected(theme);
		setError(null);
		document.documentElement.dataset.colorTheme = theme;
		setPending(true);
		const result = await setColorTheme(theme);
		setPending(false);
		if (result.error) {
			setSelected(previous);
			document.documentElement.dataset.colorTheme = previous;
			setError(result.error);
		}
	}

	return (
		<section className="mt-6 rounded-xl border border-zinc-200 bg-surface p-4">
			<h3 className="text-sm font-semibold text-foreground">Appearance</h3>
			<p className="mt-1 text-sm text-zinc-500">
				Color theme is saved on your account. Light and Dark stay on this browser.
			</p>
			<div className="mt-4 grid gap-2 sm:grid-cols-2">
				{COLOR_THEMES.map((theme) => {
					const active = selected === theme.id;
					return (
						<button
							key={theme.id}
							type="button"
							aria-pressed={active}
							disabled={pending}
							onClick={() => void choose(theme.id)}
							className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-left ${
								active ? "border-accent bg-accent-soft" : "border-zinc-200 hover:bg-zinc-50"
							}`}>
							<span className="flex shrink-0 overflow-hidden rounded-md border border-black/10">
								<span className="h-8 w-3" style={{ background: theme.ground }} />
								<span className="h-8 w-3" style={{ background: theme.ink }} />
								<span className="h-8 w-3" style={{ background: theme.accent }} />
							</span>
							<span>
								<span className="block text-sm font-medium text-foreground">{theme.label}</span>
								<span className="block text-[12px] text-zinc-500">{active ? "Current theme" : "Saved on your account"}</span>
							</span>
						</button>
					);
				})}
			</div>
			{error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
		</section>
	);
}
