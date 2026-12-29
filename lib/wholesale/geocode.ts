export type AddressHit = {
	id: string;
	label: string;
	address: string;
	area: string;
	city: string;
	lat: number;
	lng: number;
};

type NominatimAddress = {
	house_number?: string;
	road?: string;
	neighbourhood?: string;
	suburb?: string;
	city_district?: string;
	city?: string;
	town?: string;
	village?: string;
	hamlet?: string;
	county?: string;
	state?: string;
	postcode?: string;
};

type NominatimHit = {
	place_id?: number;
	lat?: string;
	lon?: string;
	display_name?: string;
	name?: string;
	address?: NominatimAddress;
};

function cityName(address: NominatimAddress) {
	return (
		address.city ||
		address.town ||
		address.village ||
		address.hamlet ||
		""
	).trim();
}

function areaName(address: NominatimAddress) {
	return (
		address.neighbourhood ||
		address.suburb ||
		address.city_district ||
		cityName(address)
	).trim();
}

export function formatAddress(hit: NominatimHit) {
	const address = hit.address || {};
	const street = [address.house_number, address.road].filter(Boolean).join(" ");
	const city = cityName(address);
	const region = [address.state, address.postcode].filter(Boolean).join(" ");
	const line = [street, city, region].filter(Boolean).join(", ");
	return line || hit.display_name || hit.name || "";
}

export function toAddressHit(hit: NominatimHit): AddressHit | null {
	const lat = Number(hit.lat);
	const lng = Number(hit.lon);
	if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
	const address = hit.address || {};
	const formatted = formatAddress(hit);
	if (!formatted) return null;
	return {
		id: String(hit.place_id || `${lat},${lng}`),
		label: hit.display_name || formatted,
		address: formatted,
		area: areaName(address),
		city: cityName(address) || (address.county || "").trim(),
		lat: +lat.toFixed(4),
		lng: +lng.toFixed(4),
	};
}

export async function searchAddresses(query: string): Promise<AddressHit[]> {
	const q = query.trim();
	if (q.length < 3) return [];
	const url = new URL("https://nominatim.openstreetmap.org/search");
	url.searchParams.set("q", q);
	url.searchParams.set("format", "jsonv2");
	url.searchParams.set("addressdetails", "1");
	url.searchParams.set("limit", "6");
	const res = await fetch(url, {
		headers: {
			Accept: "application/json",
			"User-Agent": "PuffinWholesale/1.0 (wholesale address search)",
		},
		cache: "no-store",
	});
	if (!res.ok) throw new Error("Address search failed.");
	const rows = (await res.json()) as NominatimHit[];
	const seen = new Set<string>();
	const hits: AddressHit[] = [];
	for (const row of rows) {
		const hit = toAddressHit(row);
		if (!hit) continue;
		const key = `${hit.address}|${hit.lat}|${hit.lng}`;
		if (seen.has(key)) continue;
		seen.add(key);
		hits.push(hit);
	}
	return hits;
}
