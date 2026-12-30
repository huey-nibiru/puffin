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

type PhotonProperties = {
	osm_id?: number;
	name?: string;
	housenumber?: string;
	street?: string;
	city?: string;
	town?: string;
	village?: string;
	district?: string;
	locality?: string;
	county?: string;
	state?: string;
	postcode?: string;
	country?: string;
};

type PhotonFeature = {
	geometry?: { coordinates?: number[] };
	properties?: PhotonProperties;
};

const GEOCODE_UA = "PuffinWholesale/1.0 (wholesale address search)";
const SEARCH_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const searchCache = new Map<string, { at: number; hits: AddressHit[] }>();
const searchInflight = new Map<string, Promise<AddressHit[]>>();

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

export function photonToAddressHit(feature: PhotonFeature): AddressHit | null {
	const coords = feature.geometry?.coordinates;
	const lng = Number(coords?.[0]);
	const lat = Number(coords?.[1]);
	if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
	const props = feature.properties || {};
	const street = [props.housenumber, props.street || props.name]
		.filter(Boolean)
		.join(" ");
	const city = (props.city || props.town || props.village || "").trim();
	const region = [props.state, props.postcode].filter(Boolean).join(" ");
	const formatted = [street, city, region].filter(Boolean).join(", ");
	const label = [formatted, props.country].filter(Boolean).join(", ");
	if (!formatted && !label) return null;
	return {
		id: String(props.osm_id || `${lat},${lng}`),
		label: label || formatted,
		address: formatted || label,
		area: (props.district || props.locality || city).trim(),
		city: city || (props.county || "").trim(),
		lat: +lat.toFixed(4),
		lng: +lng.toFixed(4),
	};
}

function uniqueHits(rows: Array<AddressHit | null>): AddressHit[] {
	const seen = new Set<string>();
	const hits: AddressHit[] = [];
	for (const hit of rows) {
		if (!hit) continue;
		const key = `${hit.address}|${hit.lat}|${hit.lng}`;
		if (seen.has(key)) continue;
		seen.add(key);
		hits.push(hit);
	}
	return hits;
}

async function searchNominatim(query: string): Promise<AddressHit[]> {
	const url = new URL("https://nominatim.openstreetmap.org/search");
	url.searchParams.set("q", query);
	url.searchParams.set("format", "jsonv2");
	url.searchParams.set("addressdetails", "1");
	url.searchParams.set("limit", "6");
	const res = await fetch(url, {
		headers: {
			Accept: "application/json",
			"User-Agent": GEOCODE_UA,
		},
		cache: "no-store",
	});
	if (!res.ok) throw new Error("Address search failed.");
	const rows = (await res.json()) as NominatimHit[];
	if (!Array.isArray(rows)) throw new Error("Address search failed.");
	return uniqueHits(rows.map(toAddressHit));
}

async function searchPhoton(query: string): Promise<AddressHit[]> {
	const url = new URL("https://photon.komoot.io/api/");
	url.searchParams.set("q", query);
	url.searchParams.set("limit", "6");
	const res = await fetch(url, {
		headers: {
			Accept: "application/json",
			"User-Agent": GEOCODE_UA,
		},
		cache: "no-store",
	});
	if (!res.ok) throw new Error("Address search failed.");
	const data = (await res.json()) as { features?: PhotonFeature[] };
	return uniqueHits((data.features || []).map(photonToAddressHit));
}

type CensusMatch = {
	matchedAddress?: string;
	coordinates?: { x?: number; y?: number };
	addressComponents?: {
		city?: string;
		state?: string;
		zip?: string;
	};
};

function censusToAddressHit(match: CensusMatch): AddressHit | null {
	const lat = Number(match.coordinates?.y);
	const lng = Number(match.coordinates?.x);
	if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
	const formatted = (match.matchedAddress || "").trim();
	if (!formatted) return null;
	const city = (match.addressComponents?.city || "").trim();
	return {
		id: `${lat},${lng}`,
		label: formatted,
		address: formatted,
		area: city,
		city,
		lat: +lat.toFixed(4),
		lng: +lng.toFixed(4),
	};
}

async function searchCensus(query: string): Promise<AddressHit[]> {
	const url = new URL(
		"https://geocoding.geo.census.gov/geocoder/locations/onelineaddress",
	);
	url.searchParams.set("address", query);
	url.searchParams.set("benchmark", "Public_AR_Current");
	url.searchParams.set("format", "json");
	const res = await fetch(url, {
		headers: { Accept: "application/json", "User-Agent": GEOCODE_UA },
		cache: "no-store",
	});
	if (!res.ok) throw new Error("Address search failed.");
	const data = (await res.json()) as {
		result?: { addressMatches?: CensusMatch[] };
	};
	return uniqueHits((data.result?.addressMatches || []).map(censusToAddressHit));
}

type ArcGisCandidate = {
	address?: string;
	location?: { x?: number; y?: number };
	attributes?: { City?: string; Region?: string; Postal?: string };
};

function arcgisToAddressHit(candidate: ArcGisCandidate): AddressHit | null {
	const lat = Number(candidate.location?.y);
	const lng = Number(candidate.location?.x);
	if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
	const formatted = (candidate.address || "").trim();
	if (!formatted) return null;
	const city = (candidate.attributes?.City || "").trim();
	return {
		id: `${lat},${lng}`,
		label: formatted,
		address: formatted,
		area: city,
		city,
		lat: +lat.toFixed(4),
		lng: +lng.toFixed(4),
	};
}

async function searchArcGis(query: string): Promise<AddressHit[]> {
	const url = new URL(
		"https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates",
	);
	url.searchParams.set("f", "json");
	url.searchParams.set("maxLocations", "6");
	url.searchParams.set("outFields", "City,Region,Postal");
	url.searchParams.set("singleLine", query);
	const res = await fetch(url, {
		headers: { Accept: "application/json", "User-Agent": GEOCODE_UA },
		cache: "no-store",
	});
	if (!res.ok) throw new Error("Address search failed.");
	const data = (await res.json()) as { candidates?: ArcGisCandidate[] };
	return uniqueHits((data.candidates || []).map(arcgisToAddressHit));
}

async function firstHits(
	searches: Array<() => Promise<AddressHit[]>>,
): Promise<AddressHit[]> {
	for (const search of searches) {
		try {
			const hits = await search();
			if (hits.length) return hits;
		} catch {
			/* try the next geocoder */
		}
	}
	return [];
}

async function lookupAddresses(query: string): Promise<AddressHit[]> {
	return firstHits([
		() => searchNominatim(query),
		() => searchCensus(query),
		() => searchArcGis(query),
		() => searchPhoton(query),
	]);
}

export async function searchAddresses(query: string): Promise<AddressHit[]> {
	const q = query.trim();
	if (q.length < 3) return [];
	const cacheKey = q.toLowerCase();
	const cached = searchCache.get(cacheKey);
	if (cached && Date.now() - cached.at < SEARCH_CACHE_TTL_MS) {
		return cached.hits;
	}
	const pending = searchInflight.get(cacheKey);
	if (pending) return pending;
	const work = lookupAddresses(q)
		.then((hits) => {
			if (hits.length) searchCache.set(cacheKey, { at: Date.now(), hits });
			return hits;
		})
		.finally(() => {
			searchInflight.delete(cacheKey);
		});
	searchInflight.set(cacheKey, work);
	return work;
}
