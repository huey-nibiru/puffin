export function formatDuration(ms: number | null): string {
	if (ms == null || Number.isNaN(ms)) return "—";
	const seconds = Math.max(0, Math.round(ms / 1000));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.floor(seconds / 60);
	const remSeconds = seconds % 60;
	if (minutes < 60) return remSeconds ? `${minutes}m ${remSeconds}s` : `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	const remMinutes = minutes % 60;
	if (hours < 24) return remMinutes ? `${hours}h ${remMinutes}m` : `${hours}h`;
	const days = Math.floor(hours / 24);
	const remHours = hours % 24;
	return remHours ? `${days}d ${remHours}h` : `${days}d`;
}

export function formatPercent(ratio: number | null, digits = 1): string {
	if (ratio == null || Number.isNaN(ratio)) return "—";
	return `${(ratio * 100).toFixed(digits)}%`;
}

export function formatDecimal(value: number | null, digits = 1): string {
	if (value == null || Number.isNaN(value)) return "—";
	return value.toFixed(digits);
}

export function formatCount(value: number | null): string {
	if (value == null || Number.isNaN(value)) return "—";
	return new Intl.NumberFormat("en-US").format(value);
}

export function formatDelta(deltaPct: number | null): string | null {
	if (deltaPct == null || !Number.isFinite(deltaPct)) return null;
	return `${Math.abs(deltaPct).toFixed(0)}%`;
}
