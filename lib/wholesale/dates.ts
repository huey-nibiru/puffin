export function pad(n: number): string {
	return String(n).padStart(2, "0");
}

export function today(now = new Date()): string {
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function daysAgo(d: string | null | undefined, now = Date.now()): number {
	if (!d) return 0;
	const [y, m, dd] = d.split("-").map(Number);
	return Math.floor((now - new Date(y, m - 1, dd).getTime()) / 864e5);
}

export function monthKey(now = new Date()): string {
	return today(now).slice(0, 7);
}
