export const COLOR_THEMES = [
	{ id: "puffin", label: "Puffin", ground: "#f4f1ea", ink: "#171513", accent: "#f15a22" },
	{ id: "mono", label: "Mono", ground: "#f7f7f7", ink: "#111111", accent: "#111111" },
	{ id: "lava", label: "Lava", ground: "#fff6f4", ink: "#3f1212", accent: "#e11d2e" },
	{ id: "coral", label: "Coral reef", ground: "#f3f8fb", ink: "#0c2340", accent: "#0e7490" },
	{ id: "earth", label: "Earth", ground: "#f4f1e8", ink: "#2c2618", accent: "#6b7c3a" },
] as const;

export type ColorTheme = (typeof COLOR_THEMES)[number]["id"];

export function isColorTheme(value: string): value is ColorTheme {
	return COLOR_THEMES.some((theme) => theme.id === value);
}
