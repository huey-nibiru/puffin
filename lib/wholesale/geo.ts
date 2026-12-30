export type LatLng = { lat: number; lng: number };

export function hasCoords<T extends { lat?: number | null; lng?: number | null }>(
	r: T | null | undefined,
): r is T & LatLng {
	return (
		!!r &&
		typeof r.lat === "number" &&
		typeof r.lng === "number" &&
		!Number.isNaN(r.lat) &&
		!Number.isNaN(r.lng)
	);
}

export function accountGeocodeQuery(row: {
	address?: string | null;
	area?: string | null;
	city?: string | null;
}): string {
	return [row.address, row.area, row.city]
		.map((value) => (value || "").trim())
		.filter((value) => value && value !== "Other" && value !== "Unverified")
		.filter((value, index, all) => all.indexOf(value) === index)
		.join(", ");
}

export function haversineKm(a: LatLng, b: LatLng): number {
	const R = 6371;
	const t = Math.PI / 180;
	const dl = (b.lat - a.lat) * t;
	const dg = (b.lng - a.lng) * t;
	const x =
		Math.sin(dl / 2) ** 2 +
		Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dg / 2) ** 2;
	return 2 * R * Math.asin(Math.sqrt(x));
}

export function roadMiles(a: LatLng, b: LatLng): number {
	return haversineKm(a, b) * 1.3 * 0.621;
}
