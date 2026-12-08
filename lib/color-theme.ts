export const COLOR_THEMES = [
	{
		id: "earth",
		label: "Earth",
		ground: "#f3efe6",
		ink: "#2e291f",
		accent: "#6d7344",
		swatch: "radial-gradient(circle at 32% 28%, #efe6c4 0%, #8a9a4a 46%, #6b4a2a 100%)",
	},
	{
		id: "fire",
		label: "Fire",
		ground: "#fbf3f1",
		ink: "#3f1614",
		accent: "#d14332",
		swatch: "radial-gradient(circle at 32% 26%, #f6c9a0 0%, #e24a38 46%, #8c1e22 100%)",
	},
	{
		id: "water",
		label: "Water",
		ground: "#eef3f2",
		ink: "#1a2c30",
		accent: "#3d6f6c",
		swatch: "radial-gradient(circle at 32% 28%, #e7f3f1 0%, #4f8f8a 48%, #1d4a52 100%)",
	},
	{
		id: "air",
		label: "Air",
		ground: "#f4f6f5",
		ink: "#243036",
		accent: "#6d8794",
		swatch: "radial-gradient(circle at 32% 26%, #ffffff 0%, #d5e2ea 52%, #8aa0ae 100%)",
	},
] as const;

export type ColorTheme = (typeof COLOR_THEMES)[number]["id"];

export function isColorTheme(value: string): value is ColorTheme {
	return COLOR_THEMES.some((theme) => theme.id === value);
}

export const COLOR_THEME_STORAGE_KEY = "nooly-color-theme";
