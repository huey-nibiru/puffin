import { unscopedQuery } from "@/db";
import { isColorTheme, type ColorTheme } from "@/lib/color-theme";

let ready: Promise<void> | null = null;

export function ensureColorThemeColumn(): Promise<void> {
	if (!ready) {
		ready = unscopedQuery(
			`ALTER TABLE users ADD COLUMN IF NOT EXISTS color_theme varchar(32) NOT NULL DEFAULT 'puffin'`,
		)
			.then(() => undefined)
			.catch((error) => {
				ready = null;
				throw error;
			});
	}
	return ready;
}

export async function colorThemeForUser(userId: string): Promise<ColorTheme> {
	await ensureColorThemeColumn();
	const rows = await unscopedQuery<{ color_theme: string }>(
		`SELECT color_theme FROM users WHERE id = $1 LIMIT 1`,
		[userId],
	);
	const value = rows[0]?.color_theme;
	return value && isColorTheme(value) ? value : "puffin";
}
