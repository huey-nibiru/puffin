"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
	LayerGroup,
	Map as LeafletMapInstance,
	LeafletMouseEvent,
} from "leaflet";
import "leaflet/dist/leaflet.css";
import { KIND, SC, STAGES, VIEWS, type MapView } from "@/lib/wholesale/constants";
import { hasCoords } from "@/lib/wholesale/geo";
import type { AddressHit } from "@/lib/wholesale/geocode";
import { onRoad, shipPos } from "@/lib/wholesale/rules";
import type {
	WholesaleCustomer,
	WholesaleShipment,
	WholesaleSite,
} from "@/lib/wholesale/types";

type LatLng = { lat: number; lng: number };
type PinnedAccount = WholesaleCustomer & LatLng;

const geoCache = new Map<string, LatLng>();

type WholesaleLeafletMapProps = {
	view: MapView;
	mode: "pins" | "den";
	accounts: WholesaleCustomer[];
	sites: WholesaleSite[];
	ships: WholesaleShipment[];
	showShips: boolean;
	shipF: "active" | "all";
	nowClock: number;
	sel: string | null;
	stops: LatLng[];
	warehouse: LatLng;
	placing: boolean;
	onPlace: (pos: LatLng) => void;
	onSelectAccount: (id: string) => void;
	onSelectShip: (id: string) => void;
	onSelectSite: (id: string) => void;
};

function esc(s: string) {
	return s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

function fitView(map: LeafletMapInstance, view: MapView) {
	const B = VIEWS[view];
	map.invalidateSize();
	map.fitBounds(
		[
			[B.s, B.w],
			[B.n, B.e],
		],
		{ padding: [16, 16], animate: false },
	);
}

function accountQuery(row: WholesaleCustomer) {
	return [row.address, row.area, row.city]
		.map((value) => (value || "").trim())
		.filter((value) => value && value !== "Other" && value !== "Unverified")
		.filter((value, index, all) => all.indexOf(value) === index)
		.join(", ");
}

function stageLabel(stage: string) {
	return (STAGES as readonly string[]).includes(stage) ? stage : "Outreach sent";
}

function wait(ms: number) {
	return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function WholesaleLeafletMap({
	view,
	mode,
	accounts,
	sites,
	ships,
	showShips,
	shipF,
	nowClock,
	sel,
	stops,
	warehouse,
	placing,
	onPlace,
	onSelectAccount,
	onSelectShip,
	onSelectSite,
}: WholesaleLeafletMapProps) {
	const hostRef = useRef<HTMLDivElement | null>(null);
	const mapRef = useRef<LeafletMapInstance | null>(null);
	const layerRef = useRef<LayerGroup | null>(null);
	const leafletRef = useRef<typeof import("leaflet") | null>(null);
	const placingRef = useRef(placing);
	const viewRef = useRef(view);
	const onPlaceRef = useRef(onPlace);
	const onSelectAccountRef = useRef(onSelectAccount);
	const onSelectShipRef = useRef(onSelectShip);
	const onSelectSiteRef = useRef(onSelectSite);
	const [ready, setReady] = useState(false);
	const [fallback, setFallback] = useState<Record<string, LatLng>>({});
	const locateKey = accounts
		.map((row) =>
			[
				row.id,
				row.lat ?? "",
				row.lng ?? "",
				row.address,
				row.area,
				row.city,
			].join(":"),
		)
		.join("|");

	placingRef.current = placing;
	viewRef.current = view;
	onPlaceRef.current = onPlace;
	onSelectAccountRef.current = onSelectAccount;
	onSelectShipRef.current = onSelectShip;
	onSelectSiteRef.current = onSelectSite;

	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		let cancelled = false;
		let map: LeafletMapInstance | null = null;
		let observer: ResizeObserver | null = null;

		(async () => {
			const leaflet = await import("leaflet");
			if (cancelled || !hostRef.current) return;
			leafletRef.current = leaflet;
			map = leaflet.map(host, {
				zoomControl: true,
				attributionControl: true,
				scrollWheelZoom: true,
			});
			leaflet
				.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
					maxZoom: 19,
					attribution:
						'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
				})
				.addTo(map);
			layerRef.current = leaflet.layerGroup().addTo(map);
			map.on("click", (event: LeafletMouseEvent) => {
				if (!placingRef.current) return;
				onPlaceRef.current({
					lat: +event.latlng.lat.toFixed(4),
					lng: +event.latlng.lng.toFixed(4),
				});
			});
			map.setView([37.5, -96], 4);
			mapRef.current = map;
			observer = new ResizeObserver(() => map?.invalidateSize());
			observer.observe(host);
			requestAnimationFrame(() => {
				if (!cancelled && map) fitView(map, viewRef.current);
			});
			setReady(true);
		})();

		return () => {
			cancelled = true;
			observer?.disconnect();
			map?.remove();
			mapRef.current = null;
			layerRef.current = null;
			leafletRef.current = null;
			setReady(false);
		};
	}, []);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			const next: Record<string, LatLng> = {};
			for (const row of accounts) {
				if (hasCoords(row)) continue;
				const query = accountQuery(row);
				if (query.length < 3) continue;
				const cached = geoCache.get(query);
				if (cached) {
					next[row.id] = cached;
					continue;
				}
				try {
					const res = await fetch(
						`/api/wholesale/geocode?q=${encodeURIComponent(query)}`,
					);
					const data = (await res.json()) as { results?: AddressHit[] };
					const hit = data.results?.[0];
					if (!hit) continue;
					const pos = { lat: hit.lat, lng: hit.lng };
					geoCache.set(query, pos);
					next[row.id] = pos;
				} catch {
					continue;
				}
				await wait(1100);
				if (cancelled) return;
			}
			if (!cancelled) setFallback(next);
		})();
		return () => {
			cancelled = true;
		};
	}, [locateKey]);

	const pinned = useMemo(() => {
		const rows: PinnedAccount[] = [];
		accounts.forEach((row) => {
			if (hasCoords(row)) {
				rows.push(row);
				return;
			}
			const pos = fallback[row.id];
			if (pos) rows.push({ ...row, ...pos, approx: true });
		});
		return rows;
	}, [accounts, fallback]);

	useEffect(() => {
		const map = mapRef.current;
		if (!ready || !map) return;
		const fit = () => {
			map.invalidateSize();
			if (pinned.length) {
				map.fitBounds(
					pinned.map((row) => [row.lat, row.lng]),
					{ padding: [48, 48], maxZoom: 10, animate: false },
				);
				return;
			}
			fitView(map, view);
		};
		fit();
		const frame = requestAnimationFrame(fit);
		return () => cancelAnimationFrame(frame);
	}, [pinned, ready, view]);

	useEffect(() => {
		const host = hostRef.current;
		if (host) host.style.cursor = placing ? "crosshair" : "";
	}, [placing]);

	useEffect(() => {
		const leaflet = leafletRef.current;
		const layer = layerRef.current;
		const map = mapRef.current;
		if (!ready || !leaflet || !layer || !map) return;
		layer.clearLayers();

		if (mode === "den") {
			const km =
				view === "LA" ? 4 : view === "SoCal" ? 10 : view === "California" ? 30 : 120;
			const step = km / 111;
			const ck = Math.cos(0.6);
			const bins: Record<string, number> = {};
			pinned.forEach((row) => {
				const key = `${Math.floor(row.lat / step)}:${Math.floor((row.lng * ck) / step)}`;
				bins[key] = (bins[key] || 0) + 1;
			});
			const max = Math.max(1, ...Object.values(bins));
			Object.entries(bins).forEach(([key, count]) => {
				const [i, j] = key.split(":").map(Number);
				const lat = i * step;
				const lng = (j * step) / ck;
				leaflet
					.rectangle(
						[
							[lat, lng],
							[lat + step, lng + step / ck],
						],
						{
							color: "#3b82f6",
							weight: 0,
							fillColor: "#3b82f6",
							fillOpacity: 0.2 + (0.55 * count) / max,
						},
					)
					.bindTooltip(String(count), {
						permanent: true,
						direction: "center",
						className: "wden",
					})
					.addTo(layer);
			});
		}

		if (stops.length) {
			leaflet
				.polyline(
					[warehouse, ...stops].map((stop) => [stop.lat, stop.lng]),
					{
						color: "#111111",
						weight: 2,
						dashArray: "6 5",
					},
				)
				.addTo(layer);
		}

		if (mode === "pins") {
			pinned.forEach((row) => {
				const stage = stageLabel(row.stage);
				const color = SC[stage as keyof typeof SC] || "#999";
				const on = sel === row.id;
				if (row.approx) {
					leaflet
						.circleMarker([row.lat, row.lng], {
							radius: on ? 13 : 10,
							color,
							weight: 1.5,
							opacity: 0.5,
							fill: false,
							interactive: false,
						})
						.addTo(layer);
				}
				const marker = leaflet.circleMarker([row.lat, row.lng], {
					radius: on ? 8 : 6,
					color: on ? "#111" : "#fff",
					weight: 2,
					fillColor: color,
					fillOpacity: 1,
				});
				marker.on("click", (event) => {
					leaflet.DomEvent.stopPropagation(event);
					if (placingRef.current) {
						onPlaceRef.current({
							lat: +row.lat.toFixed(4),
							lng: +row.lng.toFixed(4),
						});
						return;
					}
					onSelectAccountRef.current(row.id);
				});
				marker.addTo(layer);
			});
		}

		if (showShips) {
			ships.forEach((ship) => {
				if (!hasCoords(ship.from) || !hasCoords(ship.to)) return;
				const active = onRoad(ship, nowClock);
				if (
					!active &&
					shipF === "active" &&
					!(ship.pickupAt && ship.pickupAt > nowClock)
				)
					return;
				leaflet
					.polyline(
						[
							[ship.from.lat, ship.from.lng],
							[ship.to.lat, ship.to.lng],
						],
						{
							color: active ? "#2563eb" : "#c4c4bf",
							weight: active ? 2 : 1.2,
							opacity: active ? 0.9 : 0.7,
							dashArray: active ? undefined : "4 4",
						},
					)
					.addTo(layer);
				if (!active) return;
				const pos = shipPos(ship, nowClock);
				if (!pos) return;
				const truck = leaflet.marker([pos.lat, pos.lng], {
					icon: leaflet.divIcon({
						className: "wtruck",
						html: `<span class="wtruck-body"></span><span class="wtruck-cab"></span><em>${esc(ship.ref || ship.mode || "Truck")} · ${Math.round(pos.f * 100)}%</em>`,
						iconSize: [28, 16],
						iconAnchor: [10, 8],
					}),
				});
				truck.on("click", (event) => {
					leaflet.DomEvent.stopPropagation(event);
					if (placingRef.current) {
						onPlaceRef.current({
							lat: +pos.lat.toFixed(4),
							lng: +pos.lng.toFixed(4),
						});
						return;
					}
					onSelectShipRef.current(ship.id);
				});
				truck.addTo(layer);
			});
		}

		sites.filter(hasCoords).forEach((site) => {
			const color = KIND[site.kind as keyof typeof KIND] || "#a3a39e";
			const marker = leaflet.marker([site.lat, site.lng], {
				icon: leaflet.divIcon({
					className: "wsite",
					html: `<i style="background:${color}"></i><em>${esc(site.short || site.name)}</em>`,
					iconSize: [16, 16],
					iconAnchor: [8, 8],
				}),
			});
			marker.on("click", (event) => {
				leaflet.DomEvent.stopPropagation(event);
				if (placingRef.current) {
					onPlaceRef.current({
						lat: +site.lat.toFixed(4),
						lng: +site.lng.toFixed(4),
					});
					return;
				}
				onSelectSiteRef.current(site.id);
			});
			marker.addTo(layer);
		});
	}, [
		accounts,
		fallback,
		mode,
		nowClock,
		ready,
		sel,
		shipF,
		ships,
		showShips,
		pinned,
		sites,
		stops,
		view,
		warehouse,
	]);

	return (
		<div
			ref={hostRef}
			className="leaflet-map"
			role="img"
			aria-label="Map of accounts, sites and shipments"
		/>
	);
}
