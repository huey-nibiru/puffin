/** Same total Their Order shows: current total after edits, else the original. */
export function orderDisplayTotal(
	currentTotal: string | null | undefined,
	total: string | null | undefined,
): number | null {
	const raw = currentTotal ?? total;
	if (raw == null || raw === "") return null;
	const parsed = Number(raw);
	return Number.isFinite(parsed) ? parsed : null;
}
