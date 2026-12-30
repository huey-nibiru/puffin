export function pad(n: number): string {
	return String(n).padStart(2, "0");
}

export function today(now = new Date()): string {
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function daysAgoIso(days: number, now = Date.now()): string {
	return new Date(now - days * 864e5).toISOString().slice(0, 10);
}
