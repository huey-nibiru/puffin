"use client";

import {
	createContext,
	useContext,
	useEffect,
	useMemo,
	useState,
	type ReactNode,
} from "react";
import {
	COLOR_THEME_STORAGE_KEY,
	isColorTheme,
	type ColorTheme,
} from "@/lib/color-theme";

export const THEME_STORAGE_KEY = "nooly-theme";

export type Theme = "light" | "dark" | "system";

type ThemeContextValue = {
	theme: Theme;
	setTheme: (theme: Theme) => void;
	toggleTheme: () => void;
	colorTheme: ColorTheme;
	setColorTheme: (theme: ColorTheme) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function systemIsDark() {
	return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function readStoredTheme(): Theme {
	try {
		const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
		if (stored === "light" || stored === "dark" || stored === "system") {
			return stored;
		}
	} catch {
		// Ignore storage access errors (private browsing, etc).
	}
	return "system";
}

function readStoredColorTheme(): ColorTheme {
	try {
		const stored = window.localStorage.getItem(COLOR_THEME_STORAGE_KEY);
		if (stored && isColorTheme(stored)) return stored;
	} catch {
		// Ignore storage access errors (private browsing, etc).
	}
	return "earth";
}

function resolvedDark(theme: Theme) {
	return theme === "dark" || (theme === "system" && systemIsDark());
}

export function applyTheme(theme: Theme) {
	const dark = resolvedDark(theme);
	document.documentElement.classList.toggle("dark", dark);
	document.documentElement.style.colorScheme = dark ? "dark" : "light";
	try {
		window.localStorage.setItem(THEME_STORAGE_KEY, theme);
	} catch {
		// Ignore storage access errors (private browsing, etc).
	}
}

export function applyColorTheme(theme: ColorTheme) {
	document.documentElement.dataset.colorTheme = theme;
	try {
		window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, theme);
	} catch {
		// Ignore storage access errors (private browsing, etc).
	}
}

export const themeInitScript = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var t=localStorage.getItem(k);if(t!=="light"&&t!=="dark"&&t!=="system"){t="system"}var dark=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",dark);document.documentElement.style.colorScheme=dark?"dark":"light";var c=localStorage.getItem(${JSON.stringify(COLOR_THEME_STORAGE_KEY)});if(c==="earth"||c==="fire"||c==="water"||c==="air"){document.documentElement.dataset.colorTheme=c}else{document.documentElement.dataset.colorTheme="earth"}}catch(e){}})();`;

/** Runs before paint on a full load. Client renders treat it as plain text so React does not warn. */
export function ThemeInitScript() {
	return (
		<script
			id="nooly-theme"
			type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
			suppressHydrationWarning
			dangerouslySetInnerHTML={{ __html: themeInitScript }}
		/>
	);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
	const [theme, setThemeState] = useState<Theme>("system");
	const [colorTheme, setColorThemeState] = useState<ColorTheme>("earth");

	useEffect(() => {
		const next = readStoredTheme();
		const color = readStoredColorTheme();
		setThemeState(next);
		setColorThemeState(color);
		applyTheme(next);
		applyColorTheme(color);
	}, []);

	useEffect(() => {
		if (theme !== "system") return;
		const media = window.matchMedia("(prefers-color-scheme: dark)");
		function sync() {
			applyTheme("system");
		}
		media.addEventListener("change", sync);
		return () => media.removeEventListener("change", sync);
	}, [theme]);

	const value = useMemo(
		() => ({
			theme,
			setTheme: (next: Theme) => {
				setThemeState(next);
				applyTheme(next);
			},
			toggleTheme: () => {
				setThemeState((current) => {
					const next = resolvedDark(current) ? "light" : "dark";
					applyTheme(next);
					return next;
				});
			},
			colorTheme,
			setColorTheme: (next: ColorTheme) => {
				setColorThemeState(next);
				applyColorTheme(next);
			},
		}),
		[theme, colorTheme],
	);

	return (
		<ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
	);
}

export function useTheme() {
	const context = useContext(ThemeContext);
	if (!context) {
		return {
			theme: "system" as Theme,
			setTheme: () => {},
			toggleTheme: () => {},
			colorTheme: "earth" as ColorTheme,
			setColorTheme: () => {},
		};
	}
	return context;
}
