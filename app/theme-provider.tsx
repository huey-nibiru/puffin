"use client";

import {
	createContext,
	useContext,
	useEffect,
	useMemo,
	useState,
	type ReactNode,
} from "react";

export const THEME_STORAGE_KEY = "puffin-theme";

export type Theme = "light" | "dark" | "system";

type ThemeContextValue = {
	theme: Theme;
	setTheme: (theme: Theme) => void;
	toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function prefersDark(): boolean {
	return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function isTheme(value: string | null): value is Theme {
	return value === "light" || value === "dark" || value === "system";
}

function readStoredTheme(): Theme {
	try {
		const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
		if (isTheme(stored)) return stored;
	} catch {
		// Ignore storage access errors (private browsing, etc).
	}
	return prefersDark() ? "dark" : "light";
}

function themeIsDark(theme: Theme): boolean {
	if (theme === "system") return prefersDark();
	return theme === "dark";
}

export function applyTheme(theme: Theme) {
	const dark = themeIsDark(theme);
	document.documentElement.classList.toggle("dark", dark);
	document.documentElement.style.colorScheme = dark ? "dark" : "light";
	try {
		window.localStorage.setItem(THEME_STORAGE_KEY, theme);
	} catch {
		// Ignore storage access errors (private browsing, etc).
	}
}

export const themeInitScript = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var t=localStorage.getItem(k);if(t!=="light"&&t!=="dark"&&t!=="system"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);document.documentElement.style.colorScheme=d?"dark":"light"}catch(e){}})();`;

export function ThemeProvider({ children }: { children: ReactNode }) {
	const [theme, setThemeState] = useState<Theme>("light");

	useEffect(() => {
		const next = readStoredTheme();
		setThemeState(next);
		applyTheme(next);
	}, []);

	useEffect(() => {
		if (theme !== "system") return;
		const media = window.matchMedia("(prefers-color-scheme: dark)");
		const apply = () => applyTheme("system");
		media.addEventListener("change", apply);
		return () => media.removeEventListener("change", apply);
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
					const resolved =
						current === "system" ? (prefersDark() ? "dark" : "light") : current;
					const next = resolved === "dark" ? "light" : "dark";
					applyTheme(next);
					return next;
				});
			},
		}),
		[theme],
	);

	return (
		<ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
	);
}

export function useTheme() {
	const context = useContext(ThemeContext);
	if (!context) {
		return {
			theme: "light" as Theme,
			setTheme: () => {},
			toggleTheme: () => {},
		};
	}
	return context;
}
