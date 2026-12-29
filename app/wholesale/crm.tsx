"use client";

import Link from "next/link";
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type FormEvent,
	type MouseEvent,
	type ReactNode,
} from "react";
import { UserMenu } from "@/app/home/desk/user-menu";
import {
	PREFS_EVENT,
	readPresence,
	type Presence,
} from "@/app/home/desk/desk-prefs";
import {
	CITIES,
	GOAL,
	KIND,
	SC,
	SHIP_MODES,
	SHTAG,
	SITE_KINDS,
	SSC,
	SSTAT,
	STAG,
	STAGES,
	VIEWS,
	WARM,
	type MapView,
} from "@/lib/wholesale/constants";
import { pad, today } from "@/lib/wholesale/dates";
import { hasCoords, haversineKm } from "@/lib/wholesale/geo";
import {
	CA,
	LACOAST,
	MAP_COLORS as M,
	US,
} from "@/lib/wholesale/map-data";
import {
	currentMonthWins,
	goalStatus,
	laneName,
	mapsDirUrl,
	monthWins,
	onRoad,
	routeOrder,
	routeSummary,
	shipPos,
	stampOrder,
	todos,
	warehouse,
	warmAccounts,
} from "@/lib/wholesale/rules";
import type {
	Place,
	WholesaleCustomer,
	WholesaleShipment,
	WholesaleSite,
	WholesaleState,
} from "@/lib/wholesale/types";

const TDL = {
	all: "All",
	reply: "Reply owed",
	feedback: "Ask feedback",
	follow: "Follow-up due",
	last: "Last bump",
	ship: "Shipments",
} as const;
const TDT: Record<string, string> = {
	reply: "a",
	feedback: "v",
	follow: "b",
	last: "",
	ship: "b",
};
const TPL = {
	follow: (r: WholesaleCustomer, w: string) =>
		`Hi ${r.name},\n\nJust following up on my last note. Happy to send samples whenever works.\n\n${w}`,
	last: (r: WholesaleCustomer, w: string) =>
		`Hi ${r.name},\n\nOne last check-in. If now isn't the right time, no worries at all.\n\n${w}`,
	feedback: (_r: WholesaleCustomer, w: string) =>
		`Hi there,\n\nHope the samples arrived well. We'd love to hear what your team thought.\n\n${w}`,
	reply: (_r: WholesaleCustomer, w: string) => `Hi there,\n\n\n\n${w}`,
};

function safeUrl(u: string | null | undefined) {
	return /^https:\/\//.test(u || "") ? u! : "";
}
function dayLbl(d: Date) {
	const t = new Date();
	t.setHours(0, 0, 0, 0);
	const x = new Date(d);
	x.setHours(0, 0, 0, 0);
	const n = Math.round((x.getTime() - t.getTime()) / 864e5);
	return n === 0
		? "Today"
		: n === 1
			? "Tomorrow"
			: x.toLocaleDateString("en-US", {
					weekday: "short",
					month: "short",
					day: "numeric",
				});
}
function tm(ms: number) {
	return new Date(ms).toLocaleTimeString("en-US", {
		hour: "numeric",
		minute: "2-digit",
	});
}
function esc(s: string) {
	return s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}
function fmtD(s: string) {
	if (!s) return "";
	const [y, m, d] = s.split("-").map(Number);
	return dayLbl(new Date(y, m - 1, d));
}
function fmtT(ms: number | null | undefined) {
	return ms ? `${dayLbl(new Date(ms))}, ${tm(ms)}` : "";
}
function toLocalInput(ms: number | null | undefined) {
	if (!ms) return "";
	const d = new Date(ms);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromInput(v: string) {
	return v ? new Date(v).getTime() : null;
}
function Pill({
	s,
	ship,
}: {
	s: string;
	ship?: boolean;
}) {
	const cls = ship ? SHTAG[s as keyof typeof SHTAG] : STAG[s as keyof typeof STAG];
	return <span className={`tag ${cls || ""}`}>{s}</span>;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
	const res = await fetch(url, init);
	const data = (await res.json().catch(() => ({}))) as T & { error?: string };
	if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
	return data;
}

type DialogKind = "account" | "ship" | "check" | "site" | "mail" | "welcome" | null;

export type WholesaleAccount = {
	name: string;
	email: string;
	role: string;
	accountId: string;
	accountName: string;
	workspaces: Array<{ id: string; name: string; role: string }>;
};

export function WholesaleCrm({ user }: { user: WholesaleAccount }) {
	const [state, setState] = useState<WholesaleState | null>(null);
	const [live, setLive] = useState(false);
	const [banner, setBanner] = useState("");
	const [dbLabel, setDbLabel] = useState("Connecting");
	const [dbDot, setDbDot] = useState("run");
	const [toast, setToast] = useState("");
	const [view, setView] = useState<MapView>("USA");
	const [mode, setMode] = useState<"pins" | "den">("pins");
	const [showShips, setShowShips] = useState(true);
	const [placing, setPlacing] = useState<((pos: { lat: number; lng: number }) => void) | null>(null);
	const [route, setRoute] = useState<Set<string>>(new Set());
	const [sel, setSel] = useState<string | null>(null);
	const [cityP, setCityP] = useState("All");
	const [shipF, setShipF] = useState<"active" | "all">("active");
	const [clockT, setClockT] = useState<number | null>(null);
	const [clockMs, setClockMs] = useState(Date.now());
	const [playing, setPlaying] = useState(false);
	const [tdMore, setTdMore] = useState(false);
	const [tdF, setTdF] = useState("all");
	const [q, setQ] = useState("");
	const [fcity, setFcity] = useState("");
	const [fstage, setFstage] = useState("");
	const [fowner, setFowner] = useState("");
	const [cq, setCq] = useState("");
	const [scanStat, setScanStat] = useState(
		"The scan asks Claude. It sends names, companies, email domains, tags, order counts and spend.",
	);
	const [scanning, setScanning] = useState(false);
	const [syncing, setSyncing] = useState(false);
	const [asked, setAsked] = useState(false);
	const [dialog, setDialog] = useState<DialogKind>(null);
	const [account, setAccount] = useState<WholesaleCustomer | null>(null);
	const [accountPos, setAccountPos] = useState<{ lat: number; lng: number } | null>(null);
	const [shipment, setShipment] = useState<WholesaleShipment | null>(null);
	const [site, setSite] = useState<WholesaleSite | null>(null);
	const [sitePos, setSitePos] = useState<{ lat: number; lng: number } | null>(null);
	const [mailKind, setMailKind] = useState("reply");
	const [me, setMe] = useState(user.name);
	const [navOn, setNavOn] = useState("");
	const [userMenuOpen, setUserMenuOpen] = useState(false);
	const [presence, setPresence] = useState<Presence>("online");
	const userMenuRef = useRef<HTMLDivElement | null>(null);
	const mapRef = useRef<SVGSVGElement | null>(null);
	const toastTimer = useRef<number | null>(null);
	const playTimer = useRef<number | null>(null);
	const csvRef = useRef<HTMLInputElement | null>(null);
	const shipDraft = useRef<{ from: Place | null; to: Place | null }>({
		from: null,
		to: null,
	});
	const checkPos = useRef<{ lat: number; lng: number } | null>(null);

	const customers = state?.customers ?? [];
	const all = useMemo(
		() => customers.filter((r) => r.wholesale === true),
		[customers],
	);
	const ships = state?.shipments ?? [];
	const sites = state?.sites ?? [];
	const sync = state?.sync;
	const nowClock = clockT ?? clockMs;

	const showToast = useCallback((msg: string, ms = 2200) => {
		setToast(msg);
		if (toastTimer.current) window.clearTimeout(toastTimer.current);
		toastTimer.current = window.setTimeout(() => setToast(""), ms);
	}, []);

	const reload = useCallback(async () => {
		const next = await api<WholesaleState>("/api/wholesale/state");
		setState(next);
		setLive(true);
		setBanner("");
		setDbDot("g");
		setDbLabel(tm(Date.now()));
		return next;
	}, []);

	useEffect(() => {
		try {
			setRoute(new Set(JSON.parse(localStorage.getItem("wcrm-route") || "[]")));
			const saved = localStorage.getItem("wcrm-view") as MapView | null;
			if (saved && VIEWS[saved]) setView(saved);
			setMe(user.name);
		} catch {
			/* ignore */
		}
		reload().catch((err) => {
			setDbDot("r");
			setDbLabel("Error");
			setBanner(`Couldn't load the shared list: ${err.message || err}`);
		});
		const poll = window.setInterval(() => {
			reload().catch(() => {});
		}, 8000);
		const clock = window.setInterval(() => {
			setClockMs(Date.now());
		}, 60000);
		return () => {
			window.clearInterval(poll);
			window.clearInterval(clock);
		};
	}, [user.name, reload]);

	useEffect(() => {
		function syncPresence() {
			setPresence(readPresence());
		}
		syncPresence();
		window.addEventListener(PREFS_EVENT, syncPresence);
		window.addEventListener("storage", syncPresence);
		return () => {
			window.removeEventListener(PREFS_EVENT, syncPresence);
			window.removeEventListener("storage", syncPresence);
		};
	}, []);

	useEffect(() => {
		function close(event: globalThis.MouseEvent) {
			if (!userMenuRef.current?.contains(event.target as Node))
				setUserMenuOpen(false);
		}
		document.addEventListener("mousedown", close);
		return () => document.removeEventListener("mousedown", close);
	}, []);

	useEffect(() => {
		try {
			localStorage.setItem("wcrm-route", JSON.stringify([...route]));
		} catch {
			/* ignore */
		}
	}, [route]);

	useEffect(() => {
		if (!playing) return;
		playTimer.current = window.setInterval(() => {
			setClockT((prev) => {
				const base = prev ?? Date.now();
				const d = new Date(base);
				const mins = d.getHours() * 60 + d.getMinutes() + 10;
				if (mins > 1439) {
					setPlaying(false);
					return prev;
				}
				d.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
				return d.getTime();
			});
		}, 120);
		return () => {
			if (playTimer.current) window.clearInterval(playTimer.current);
		};
	}, [playing]);

	useEffect(() => {
		if (asked || !state) return;
		if (customers.some((r) => typeof r.wholesale === "boolean" && !r.wholesaleManual))
			return;
		setAsked(true);
		setDialog("welcome");
	}, [asked, customers, state]);

	const won = currentMonthWins(all);
	const goal = goalStatus(won.length);
	const warm = warmAccounts(all);
	const todoList = todos(all, ships);
	const stops = routeOrder(all, route, sites);
	const summary = routeSummary(stops, sites);
	const road = ships.filter((s) => onRoad(s, Date.now())).length;
	const owners = [...new Set(all.map((r) => r.owner).filter(Boolean))].sort();

	async function saveAccount(rec: WholesaleCustomer, msg?: string) {
		const saved = await api<WholesaleCustomer>("/api/wholesale/customers", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(rec),
		});
		await reload();
		if (msg) showToast(msg);
		return saved;
	}

	function pickOnMap(
		cb: (pos: { lat: number; lng: number }) => void,
		close?: boolean,
	) {
		if (close) setDialog(null);
		setPlacing(() => cb);
		mapRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
	}

	function onMapClick(e: MouseEvent<SVGSVGElement>) {
		const svg = mapRef.current;
		if (!svg) return;
		const W = svg.clientWidth;
		const H = svg.clientHeight;
		const B = VIEWS[view];
		const kx = Math.cos(((B.n + B.s) / 2) * (Math.PI / 180));
		const sx = (B.e - B.w) * kx;
		const sy = B.n - B.s;
		const s = Math.min(W / sx, H / sy);
		const ox = (W - sx * s) / 2;
		const oy = (H - sy * s) / 2;
		const inv = (x: number, y: number) =>
			[B.n - (y - oy) / s, B.w + (x - ox) / (kx * s)] as const;
		if (placing) {
			const b = svg.getBoundingClientRect();
			const [lat, lng] = inv(e.clientX - b.left, e.clientY - b.top);
			const pos = { lat: +lat.toFixed(4), lng: +lng.toFixed(4) };
			const cb = placing;
			setPlacing(null);
			cb(pos);
			return;
		}
		const target = e.target as Element;
		const pin = target.closest(".pin") as HTMLElement | null;
		if (pin?.dataset.id) {
			setSel(pin.dataset.id);
			const row = all.find((r) => r.id === pin.dataset.id) || null;
			setAccount(row);
			setAccountPos(null);
			setDialog("account");
			return;
		}
		const truck = target.closest(".truck") as HTMLElement | null;
		if (truck?.dataset.sid) {
			setShipment(ships.find((s) => s.id === truck.dataset.sid) || null);
			setDialog("ship");
			return;
		}
		const sitepin = target.closest(".sitepin") as HTMLElement | null;
		if (sitepin?.dataset.tid) {
			setSite(sites.find((s) => s.id === sitepin.dataset.tid) || null);
			setSitePos(null);
			setDialog("site");
		}
	}

	const mapHtml = useMemo(() => {
		const svg = mapRef.current;
		const W = svg?.clientWidth || 800;
		const H = svg?.clientHeight || 680;
		const B = VIEWS[view];
		const kx = Math.cos(((B.n + B.s) / 2) * (Math.PI / 180));
		const sx = (B.e - B.w) * kx;
		const sy = B.n - B.s;
		const s = Math.min(W / sx, H / sy);
		const ox = (W - sx * s) / 2;
		const oy = (H - sy * s) / 2;
		const p = (lat: number, lng: number) =>
			[ox + (lng - B.w) * kx * s, oy + (B.n - lat) * s] as const;
		const poly = (pts: Array<[number, number]>) =>
			pts.map(([a, b]) => p(a, b).map((v) => v.toFixed(1)).join(",")).join(" ");
		const small = W < 520;
		let h = `<rect width="${W}" height="${H}" fill="${M.sea}"/>`;
		h += `<polygon points="${poly(US)}" fill="${M.land}" stroke="${view === "LA" ? "none" : M.coast}" stroke-width="1"/>`;
		if (view !== "USA")
			h += `<polygon points="${poly(CA)}" fill="none" stroke="${M.cab}" stroke-width="1" stroke-dasharray="3 3"/>`;
		if (view === "LA") {
			h += `<polygon points="${poly([[34.04, -119], ...LACOAST, [33.4, -117.85], [33.4, -119]])}" fill="${M.sea}"/>`;
			h += `<polyline points="${poly(LACOAST)}" fill="none" stroke="${M.coast}" stroke-width="1.5"/>`;
		}
		const la = all.filter(hasCoords);
		const cities = new Map<string, { lat: number; lng: number; n: number }>();
		la.forEach((r) => {
			const name = (r.area || "").trim();
			if (!name) return;
			const cur = cities.get(name) || { lat: 0, lng: 0, n: 0 };
			cur.lat += r.lat;
			cur.lng += r.lng;
			cur.n += 1;
			cities.set(name, cur);
		});
		cities.forEach((c, name) => {
			const lat = c.lat / c.n;
			const lng = c.lng / c.n;
			if (lat < B.s || lat > B.n || lng < B.w || lng > B.e) return;
			const [x, y] = p(lat, lng);
			h += `<circle cx="${x}" cy="${y}" r="2" fill="${M.dot}"/><text x="${x + 5}" y="${y - 5}" fill="${M.lbl}" font-size="${small ? 10 : 11}">${esc(name)}</text>`;
		});
		if (mode === "den") {
			const km =
				view === "LA" ? 4 : view === "SoCal" ? 10 : view === "California" ? 30 : 120;
			const step = km / 111;
			const ck = Math.cos(0.6);
			const bins: Record<string, number> = {};
			la.forEach((r) => {
				const k = `${Math.floor(r.lat / step)}:${Math.floor((r.lng * ck) / step)}`;
				bins[k] = (bins[k] || 0) + 1;
			});
			const mx = Math.max(1, ...Object.values(bins));
			Object.entries(bins).forEach(([k, c]) => {
				const [i, j] = k.split(":").map(Number);
				const lat = i * step;
				const lng = (j * step) / ck;
				const [x1, y1] = p(lat + step, lng);
				const [x2, y2] = p(lat, lng + step / ck);
				h += `<rect x="${x1}" y="${y1}" width="${Math.max(6, x2 - x1)}" height="${Math.max(6, y2 - y1)}" rx="3" fill="#3b82f6" fill-opacity="${0.2 + (0.55 * c) / mx}"/><text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 + 4}" text-anchor="middle" font-size="11" font-weight="600" fill="#0b2a6b">${c}</text>`;
			});
		}
		if (stops.length) {
			h += `<polyline points="${[warehouse(sites), ...stops].map((r) => p(r.lat, r.lng).join(",")).join(" ")}" fill="none" stroke="${M.laneOn}" stroke-width="1.6" stroke-dasharray="6 5"/>`;
		}
		if (mode === "pins") {
			la.forEach((r) => {
				const [x, y] = p(r.lat, r.lng);
				const c = SC[r.stage as keyof typeof SC] || "#999";
				const on = sel === r.id;
				const lbl = view === "LA" && (on || !small);
				h += `<g class="pin" data-id="${r.id}" style="cursor:pointer">${r.approx && view === "LA" ? `<circle cx="${x}" cy="${y}" r="${on ? 13 : 10}" fill="none" stroke="${c}" stroke-opacity=".5"/>` : ""}<circle cx="${x}" cy="${y}" r="${view === "LA" ? (on ? 8 : 6) : 4}" fill="${c}" stroke="${on ? "#111" : M.pin}" stroke-width="${view === "LA" ? 2 : 1}"/>${lbl ? `<text x="${x + 11}" y="${y + 4}" fill="${M.txt}" font-size="11.5" font-weight="${on ? 700 : 500}" paint-order="stroke" stroke="${M.halo}" stroke-width="3">${r.name}</text>` : ""}<circle cx="${x}" cy="${y}" r="16" fill="transparent"/></g>`;
			});
		}
		if (showShips) {
			ships.forEach((s) => {
				if (!hasCoords(s.from) || !hasCoords(s.to)) return;
				const [x1, y1] = p(s.from.lat, s.from.lng);
				const [x2, y2] = p(s.to.lat, s.to.lng);
				const act = onRoad(s, nowClock);
				if (!act && shipF === "active" && !(s.pickupAt && s.pickupAt > nowClock))
					return;
				h += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${act ? "#2563eb" : M.laneOff}" stroke-width="${act ? 2 : 1.2}" stroke-opacity="${act ? 0.9 : 0.7}" stroke-dasharray="${act ? "" : "4 4"}"/>`;
				if (act) {
					const pos = shipPos(s, nowClock);
					if (pos) {
						const [x, y] = p(pos.lat, pos.lng);
						h += `<g class="truck" data-sid="${s.id}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="15" fill="#2563eb" fill-opacity=".14"/><rect x="${x - 9}" y="${y - 6}" width="13" height="10" rx="2" fill="#2563eb" stroke="#fff" stroke-width="1.5"/><rect x="${x + 4}" y="${y - 3}" width="6" height="7" rx="1.5" fill="#2563eb" stroke="#fff" stroke-width="1.5"/><text x="${x + 14}" y="${y - 8}" fill="${M.txt}" font-size="11.5" font-weight="600" paint-order="stroke" stroke="${M.halo}" stroke-width="3">${s.ref || s.mode || "Truck"} · ${Math.round(pos.f * 100)}%</text></g>`;
					}
				}
			});
		}
		sites.filter(hasCoords).forEach((st) => {
			const [x, y] = p(st.lat, st.lng);
			const c = KIND[st.kind as keyof typeof KIND] || "#a3a39e";
			h += `<g class="sitepin" data-tid="${st.id}" style="cursor:pointer"><rect x="${x - 6}" y="${y - 6}" width="12" height="12" rx="2" fill="${c}" stroke="${M.halo}" stroke-width="2" transform="rotate(45 ${x} ${y})"/><text x="${x + 11}" y="${y + 4}" fill="${M.txt}" font-size="11.5" font-weight="600" paint-order="stroke" stroke="${M.halo}" stroke-width="3">${st.short || st.name}</text><circle cx="${x}" cy="${y}" r="16" fill="transparent"/></g>`;
		});
		return h;
	}, [all, mode, nowClock, sel, shipF, ships, showShips, sites, stops, view]);

	useEffect(() => {
		const svg = mapRef.current;
		if (!svg) return;
		const ro = new ResizeObserver(() => setClockMs(Date.now()));
		ro.observe(svg);
		return () => ro.disconnect();
	}, []);

	const monthName = new Date().toLocaleDateString("en-US", { month: "long" });
	const hist = [3, 2, 1].map((k) => {
		const d = new Date();
		d.setMonth(d.getMonth() - k, 1);
		const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
		return [d.toLocaleDateString("en-US", { month: "short" }), monthWins(all, key).length] as const;
	});
	const filteredTodos = todoList.filter((x) => tdF === "all" || x.kind === tdF);
	const tableRows = all
		.filter(
			(r) =>
				(!fcity || r.city === fcity) &&
				(!fstage || r.stage === fstage) &&
				(!fowner || r.owner === fowner) &&
				(!q ||
					[r.name, r.area, r.notes, r.nextStep, r.address]
						.join(" ")
						.toLowerCase()
						.includes(q.toLowerCase())),
		)
		.sort(
			(a, b) =>
				(a.city === "LA" ? 0 : 1) - (b.city === "LA" ? 0 : 1) ||
				(b.lastTouch || "").localeCompare(a.lastTouch || ""),
		);
	const custRows = customers
		.filter((r) =>
			[r.name, r.email, r.company].join(" ").toLowerCase().includes(cq.toLowerCase()),
		)
		.sort((a, b) => (b.spent || 0) - (a.spent || 0));
	const shipList = ships
		.filter(
			(s) =>
				shipF === "all" ||
				onRoad(s, nowClock) ||
				s.status === "Booked" ||
				(s.pickupAt && s.pickupAt > nowClock),
		)
		.sort((a, b) => (b.pickupAt || 0) - (a.pickupAt || 0));
	const lastDelivery = ships
		.filter((s) => s.deliveredAt)
		.sort((a, b) => (b.deliveredAt || 0) - (a.deliveredAt || 0))[0];
	const laList = [...all].sort(
		(a, b) =>
			STAGES.indexOf(a.stage as (typeof STAGES)[number]) -
				STAGES.indexOf(b.stage as (typeof STAGES)[number]) ||
			a.name.localeCompare(b.name),
	);
	const pipeSet = cityP === "All" ? all : all.filter((r) => r.city === cityP);
	const pipeMax = Math.max(1, ...STAGES.map((s) => pipeSet.filter((r) => r.stage === s).length));
	const syncLabel = syncing
		? "Syncing…"
		: sync?.lastSyncedAt
			? `Synced ${new Date(sync.lastSyncedAt).toLocaleString()}`
			: "Not synced yet";
	const gmailOk = Boolean(sync?.gmailConnected);

	async function onCsv(file: File) {
		const text = await file.text();
		const result = await api<{ imported: number; state: WholesaleState }>(
			"/api/wholesale/import",
			{ method: "POST", body: text },
		);
		setState(result.state);
		showToast(`${result.imported} customers imported`);
		setAsked(false);
	}

	return (
		<div className="wcrm">
			<div className="app">
				<aside>
					<div className="ws">
						<div className="lg">W</div>
						<div>
							<b>Wholesale</b>
							<small>Account and inventory map</small>
						</div>
					</div>
					<Link href="/home" className="ni home">
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path d="M4 11.5 12 4l8 7.5" />
							<path d="M6.5 10.2V20h11V10.2" />
						</svg>
						Home
					</Link>
					<nav className="navgrp" id="nav">
						{(
							[
								[
									"sec-cust",
									"Customers",
									<svg viewBox="0 0 24 24" aria-hidden="true">
										<circle cx="12" cy="8" r="4" />
										<path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
									</svg>,
								],
								[
									"sec-goal",
									"Monthly goal",
									<svg viewBox="0 0 24 24" aria-hidden="true">
										<circle cx="12" cy="12" r="9" />
										<circle cx="12" cy="12" r="5" />
										<circle cx="12" cy="12" r="1.2" fill="currentColor" />
									</svg>,
									`${won.length}/${GOAL}`,
									won.length < goal.expected,
								],
								[
									"sec-map",
									"Map",
									<svg viewBox="0 0 24 24" aria-hidden="true">
										<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z" />
										<path d="M9 4v14M15 6v14" />
									</svg>,
								],
								[
									"moves",
									"Shipments",
									<svg viewBox="0 0 24 24" aria-hidden="true">
										<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" />
										<circle cx="7" cy="18" r="1.6" />
										<circle cx="17" cy="18" r="1.6" />
									</svg>,
								],
								[
									"sec-route",
									"Delivery route",
									<svg viewBox="0 0 24 24" aria-hidden="true">
										<circle cx="6" cy="18" r="2" />
										<circle cx="18" cy="6" r="2" />
										<path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" />
									</svg>,
								],
								[
									"sec-todo",
									"Team to-do",
									<svg viewBox="0 0 24 24" aria-hidden="true">
										<path d="M9 6h11M9 12h11M9 18h11" />
										<path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17" />
									</svg>,
								],
								[
									"sec-accounts",
									"All accounts",
									<svg viewBox="0 0 24 24" aria-hidden="true">
										<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" />
										<path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3" />
									</svg>,
								],
							] as Array<[string, string, ReactNode, string?, boolean?]>
						).map(([id, label, icon, count, hot]) => (
							<button
								key={id}
								className={`ni${navOn === id ? " on" : ""}`}
								onClick={() => {
									setNavOn(id);
									document.getElementById(id)?.scrollIntoView({
										behavior: "smooth",
										block: "start",
									});
								}}
							>
								{icon}
								{label}
								{count ? (
									<span className={`ct${hot ? " hot" : ""}`}>{count}</span>
								) : null}
							</button>
						))}
					</nav>
					<div className="navgrp">
						<h6>Status</h6>
						<div className="ni">
							<span className={`dot ${dbDot}`} />
							Shared list
							<span className="ct">{dbLabel}</span>
						</div>
						<div className="ni">
							<span className={`dot ${gmailOk ? "g" : ""}`} />
							Gmail
							<span className="ct">{gmailOk ? "Connected" : "Not connected"}</span>
						</div>
						<div className="ni">
							<span className={`dot${road ? " run" : ""}`} />
							On the road
							<span className="ct">{road}</span>
						</div>
					</div>
					<div className="me" ref={userMenuRef}>
						<button
							type="button"
							className="mebtn"
							aria-haspopup="menu"
							aria-expanded={userMenuOpen}
							onClick={() => setUserMenuOpen((open) => !open)}
						>
							<span className="av">
								{(user.name || "U").slice(0, 1).toUpperCase()}
								<span className={`pres ${presence}`} />
							</span>
							<span className="who">
								<b>{user.name}</b>
								<small>{user.role}</small>
							</span>
						</button>
						{userMenuOpen ? (
							<UserMenu
								name={user.name}
								email={user.email}
								accountId={user.accountId}
								accountName={user.accountName}
								workspaces={user.workspaces}
								agentCount={user.workspaces.length || 1}
								onClose={() => setUserMenuOpen(false)}
								onPresence={setPresence}
							/>
						) : null}
						<Link href="/settings" className="meico" aria-label="Settings">
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<circle cx="12" cy="12" r="3" />
								<path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9c.3.6.9 1 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
							</svg>
						</Link>
					</div>
				</aside>
				<main>
					<div className="sheet">
						<div className="ph">
							<div>
								<h1>Account and inventory map</h1>
								<div className="sub">
									Every account we have sampled, our sites and every pallet on the
									road. Edits here are shared with the whole team.
								</div>
							</div>
							<div className="r">
								<span className="muted small">{syncLabel}</span>
								<button
									disabled={syncing}
									onClick={async () => {
										setSyncing(true);
										try {
											const result = await api<{
												customers: number;
												state: WholesaleState;
											}>("/api/wholesale/sync", { method: "POST" });
											setState(result.state);
											showToast(`Synced ${result.customers} Shopify customers`, 2500);
										} catch (err) {
											showToast(
												err instanceof Error ? err.message : "Shopify sync failed",
												2500,
											);
										} finally {
											setSyncing(false);
										}
									}}
								>
									Sync Shopify
								</button>
								<label className="btn">
									Import Shopify CSV
									<input
										ref={csvRef}
										type="file"
										accept=".csv"
										hidden
										onChange={(e) => {
											const file = e.target.files?.[0];
											if (file) onCsv(file).catch((err) => showToast(err.message));
											e.target.value = "";
										}}
									/>
								</label>
								<button
									onClick={() => {
										setShipment(null);
										setDialog("ship");
									}}
								>
									Log a shipment
								</button>
								<button
									className="pri"
									onClick={() => {
										setAccount(null);
										setAccountPos(null);
										setDialog("account");
									}}
								>
									Add an account
								</button>
							</div>
						</div>
						<div className={`banner${banner ? " on" : ""}`}>
							<svg viewBox="0 0 24 24">
								<path d="M12 3 2 20h20z" />
								<path d="M12 10v4M12 17h.01" />
							</svg>
							<span>{banner}</span>
						</div>

						<section className="card goal" id="sec-goal">
							<div>
								<div className="top">
									<h2>
										{monthName} goal: close {GOAL} accounts
									</h2>
									<span className={`tag ${goal.tone}`}>{goal.label}</span>
								</div>
								<div className="gnum">
									{won.length}
									<span> of {GOAL} ordering</span>
								</div>
								<div className="gbar" title="Line marks where we should be today">
									<i style={{ width: `${Math.min(100, (won.length / GOAL) * 100)}%` }} />
									<u
										style={{
											left: `calc(${(new Date().getDate() / new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate()) * 100}% - 1px)`,
										}}
									/>
								</div>
								<div className="gmeta">
									<span>
										{won.length >= GOAL
											? `Done for ${monthName}. Anything more is a bonus.`
											: `${goal.need} to go · about ${goal.perWeek.toFixed(1)} a week for the ${goal.left} day${goal.left === 1 ? "" : "s"} left`}
									</span>
									<span>Pace for today: {goal.expected}</span>
								</div>
								<div className="ghist">
									{hist.map(([l, c]) => (
										<span key={l} className={`tag ${c >= GOAL ? "g" : ""}`}>
											{l}: {c}
										</span>
									))}
									{won.length ? (
										<span className="muted small">
											This month: {won.map((r) => r.name).join(", ")}
										</span>
									) : null}
								</div>
							</div>
							<div className="gnext">
								<h3>
									Closest to closing{" "}
									<span className="muted small" style={{ fontWeight: 400 }}>
										{warm.length} warm account{warm.length === 1 ? "" : "s"} to work
									</span>
								</h3>
								{warm.length ? (
									<>
										<div className="chips">
											{warm.slice(0, 10).map((r) => (
												<button
													key={r.id}
													className="chip"
													onClick={() => {
														setAccount(r);
														setDialog("account");
													}}
												>
													{r.name} <Pill s={r.stage} />
												</button>
											))}
										</div>
										<p className="muted small" style={{ margin: "10px 0 0" }}>
											Tasting accounts first, oldest touch first. An account counts
											toward the goal the day its stage is set to Ordering.
										</p>
									</>
								) : (
									<div className="empty">
										Accounts at Interested, Sample sent or Tasting show up here. Send
										samples to move more accounts in.
									</div>
								)}
							</div>
						</section>

						<div className="kpis">
							{[
								[all.length, "Accounts tracked", ""],
								[
									all.filter((r) =>
										(WARM as readonly string[]).includes(r.stage),
									).length,
									"Warm accounts",
									"y",
								],
								[all.filter((r) => r.waitingOn === "us").length, "Waiting on us", ""],
								[road, "Shipments on the road", "g"],
							].map(([n, l, b]) => (
								<div className="card kpi" key={String(l)}>
									<span>{l}</span>
									<b>{n}</b>
									<div className={`bar ${b}`} />
								</div>
							))}
						</div>

						<section className="sec" id="sec-map">
							<div className="sechd">
								<h2>Map</h2>
								<span className="note">LA, SoCal, California or the whole US</span>
							</div>
							<div className="mgrid">
								<div className="card mapcard">
									<div className="mapbox">
										<svg
											ref={mapRef}
											role="img"
											aria-label="Map of accounts, sites and shipments"
											onClick={onMapClick}
											style={{ cursor: placing ? "crosshair" : "default" }}
											dangerouslySetInnerHTML={{ __html: mapHtml }}
										/>
									</div>
									<div className="mtools">
										<span className="seg">
											{(Object.keys(VIEWS) as MapView[]).map((v) => (
												<button
													key={v}
													className={view === v ? "on" : ""}
													aria-pressed={view === v}
													onClick={() => {
														setView(v);
														localStorage.setItem("wcrm-view", v);
													}}
												>
													{v}
												</button>
											))}
										</span>
										<span className="chips">
											<button
												className="chip"
												aria-pressed={mode === "pins"}
												onClick={() => setMode("pins")}
											>
												Pins
											</button>
											<button
												className="chip"
												aria-pressed={mode === "den"}
												onClick={() => setMode("den")}
											>
												Density grid
											</button>
											<button
												className="chip"
												aria-pressed={showShips}
												onClick={() => setShowShips((v) => !v)}
											>
												Shipments
											</button>
											<button
												className="chip"
												aria-pressed={Boolean(placing)}
												onClick={() => {
													if (placing) setPlacing(null);
													else
														pickOnMap((pos) => {
															setAccount(null);
															setAccountPos(pos);
															setDialog("account");
														});
												}}
											>
												Place a pin
											</button>
										</span>
									</div>
									<div className="legend">
										{STAGES.map((s) => (
											<span key={s}>
												<i style={{ background: SC[s] }} />
												{s}
											</span>
										))}
										{Object.entries(KIND)
											.slice(0, 3)
											.map(([k, c]) => (
												<span key={k}>
													<i
														style={{
															background: c,
															borderRadius: 2,
															transform: "rotate(45deg)",
														}}
													/>
													{k}
												</span>
											))}
										<span>
											<i style={{ background: "#2563eb", borderRadius: 2 }} />
											Truck (estimated)
										</span>
									</div>
									<p className="hint">
										{placing
											? "Click the map at the right spot."
											: "Round pins are accounts (ringed ones were placed by hand from the address, accurate to about a block), diamonds are our sites, trucks are estimated shipment positions. Click anything to open it."}
									</p>
								</div>
								<div className="card side">
									<h3>
										Accounts <span className="muted small">{laList.length}</span>
									</h3>
									<p className="hint">
										Tick accounts to add them to today's delivery route.
									</p>
									<div className="lalist">
										{!state ? (
											<p className="hint">Loading the team's accounts…</p>
										) : laList.length ? (
											laList.map((r) => (
												<div
													key={r.id}
													className={`la${sel === r.id ? " on" : ""}`}
													onClick={(e) => {
														if ((e.target as HTMLElement).matches("input")) return;
														setSel(r.id);
														setView("LA");
														setAccount(r);
														setDialog("account");
													}}
												>
													<input
														type="checkbox"
														aria-label={`Add ${r.name} to route`}
														checked={route.has(r.id)}
														disabled={!hasCoords(r)}
														onChange={(e) => {
															setRoute((prev) => {
																const next = new Set(prev);
																if (e.target.checked) next.add(r.id);
																else next.delete(r.id);
																return next;
															});
														}}
													/>
													<span className="n">{r.name}</span>
													<Pill s={r.stage} />
													<span className="a">
														{r.area}
														{r.waitingOn === "us" ? (
															<>
																{" "}
																· <span className="our">Our move</span>
															</>
														) : null}
														{r.nextStep ? ` · ${r.nextStep}` : ""}
													</span>
												</div>
											))
										) : (
											<div className="empty">
												Accounts you add show up here. Use "Add an account" or "Place
												a pin" to start.
											</div>
										)}
									</div>
								</div>
							</div>
						</section>

						<section className="sec" id="moves">
							<div className="sechd">
								<h2>Inventory on the move</h2>
								<span className="note">
									Truck positions are estimated from pickup time and ETA, snapped to
									the latest check-in. Not carrier GPS.
								</span>
								<div className="r">
									<span className="chips">
										<button
											className={`chip${shipF === "active" ? " on" : ""}`}
											onClick={() => setShipF("active")}
										>
											On the road or booked
										</button>
										<button
											className={`chip${shipF === "all" ? " on" : ""}`}
											onClick={() => setShipF("all")}
										>
											All shipments
										</button>
									</span>
									<button
										className="sm"
										onClick={() => {
											setSite(null);
											setSitePos(null);
											setDialog("site");
										}}
									>
										Add a site
									</button>
								</div>
							</div>
							<div className="card clock">
								<input
									type="date"
									aria-label="Day"
									value={today(new Date(nowClock))}
									onChange={(e) => {
										const [y, m, d] = e.target.value.split("-").map(Number);
										const cur = new Date(nowClock);
										setClockT(new Date(y, m - 1, d, cur.getHours(), cur.getMinutes()).getTime());
									}}
								/>
								<input
									type="range"
									min={0}
									max={1439}
									step={5}
									aria-label="Time of day"
									value={
										new Date(nowClock).getHours() * 60 + new Date(nowClock).getMinutes()
									}
									onChange={(e) => {
										const mins = +e.target.value;
										const d = new Date(nowClock);
										d.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
										setClockT(d.getTime());
									}}
								/>
								<b>{tm(nowClock)}</b>
								<button
									className="sm"
									onClick={() => {
										setPlaying(false);
										setClockT(null);
										setClockMs(Date.now());
									}}
								>
									Now
								</button>
								<button
									className="sm"
									onClick={() => setPlaying((v) => !v)}
								>
									{playing ? "Pause" : "Play day"}
								</button>
							</div>
							<div className="ships">
								{shipList.length ? (
									shipList.map((s) => {
										const p = shipPos(s, nowClock);
										const act = onRoad(s, nowClock);
										const ck = [...(s.checkins || [])].sort((a, b) => b.at - a.at)[0];
										return (
											<div className="card sh" key={s.id}>
												<div className="top">
													<span className="lane">{laneName(s)}</span>
													<Pill s={s.status} ship />
												</div>
												<div className="meta2">
													{s.mode}
													{s.carrier ? ` · ${s.carrier}` : ""}
													{s.ref ? ` · ${s.ref}` : ""}
													{s.pallets ? ` · ${s.pallets} pallets` : ""}
												</div>
												{s.contents ? <div className="meta2">{s.contents}</div> : null}
												<div className="prog" title="Estimated progress">
													<i style={{ width: `${p ? Math.round(p.f * 100) : 0}%` }} />
												</div>
												<div className="meta2">
													Pickup {fmtT(s.pickupAt) || "not set"} ·{" "}
													{s.deliveredAt
														? `delivered ${fmtT(s.deliveredAt)}`
														: `ETA ${fmtT(s.etaAt) || "not set"}`}
													{act && p ? ` · ${p.state}` : ""}
												</div>
												{ck ? (
													<p className="ck">
														{fmtT(ck.at)}: {ck.note}
														{ck.by ? ` (${ck.by})` : ""}
													</p>
												) : null}
												<div className="row">
													<button
														className="sm"
														onClick={() => {
															setShipment(s);
															setDialog("check");
														}}
													>
														Check in
													</button>
													<button
														className="sm"
														onClick={() => {
															setShipment(s);
															setDialog("ship");
														}}
													>
														Edit
													</button>
													<button
														className="sm"
														onClick={() => {
															if (!hasCoords(s.from) || !hasCoords(s.to)) return;
															const d = haversineKm(s.from, s.to);
															setView(
																d < 60
																	? "LA"
																	: d < 350
																		? "SoCal"
																		: d < 1000
																			? "California"
																			: "USA",
															);
															if (s.pickupAt && !onRoad(s, nowClock)) {
																setClockT(
																	s.pickupAt +
																		((s.deliveredAt || s.etaAt || s.pickupAt) -
																			s.pickupAt) /
																			2,
																);
															}
															mapRef.current?.scrollIntoView({
																behavior: "smooth",
																block: "center",
															});
														}}
													>
														Show on map
													</button>
													{safeUrl(s.trackUrl) ? (
														<a href={s.trackUrl} target="_blank" rel="noopener">
															Carrier tracking
														</a>
													) : null}
												</div>
											</div>
										);
									})
								) : (
									<div className="empty">
										Nothing on the road at {fmtT(nowClock)}.
										{lastDelivery
											? ` Last delivery: ${laneName(lastDelivery)}, ${fmtT(lastDelivery.deliveredAt)}.`
											: ""}{" "}
										Switch to "All shipments" to see past moves, or use "Log a
										shipment" at the top.
									</div>
								)}
							</div>
							<div className="sites">
								{sites.map((s) => (
									<span
										key={s.id}
										className="site"
										onClick={() => {
											setSite(s);
											setSitePos(null);
											setDialog("site");
										}}
									>
										<i
											style={{
												background: KIND[s.kind as keyof typeof KIND] || "#a3a39e",
											}}
										/>
										<b>{s.name}</b>{" "}
										<span className="muted">
											{s.kind}
											{s.approx ? " · approx. pin" : ""}
										</span>
									</span>
								))}
							</div>
						</section>

						<section className="sec" id="sec-route">
							<div className="sechd">
								<h2>Delivery route</h2>
								<span className="note">
									Starts at your warehouse and visits ticked accounts nearest first
								</span>
							</div>
							<div className="rgrid">
								<div className="card rcard">
									<div className="muted small">Planned route</div>
									<div className="rsum">
										{stops.length
											? `${stops.length} stop${stops.length > 1 ? "s" : ""} · about ${summary.miles.toFixed(0)} mi · ${summary.minutes} min`
											: "No stops yet"}
									</div>
									<p className="muted small" style={{ margin: "6px 0 0" }}>
										Distances are straight line × 1.3 for roads, so treat them as a
										planning estimate.
									</p>
									<div className="btns">
										{stops.length ? (
											<a
												className="btn"
												href={mapsDirUrl(stops, sites)}
												target="_blank"
												rel="noopener"
											>
												Open in Google Maps
											</a>
										) : null}
										<button
											disabled={!stops.length}
											onClick={async () => {
												const text = [warehouse(sites), ...stops]
													.map(
														(r, i) =>
															`${i ? i : "W"}. ${r.name}, ${"address" in r ? r.address || ("area" in r ? r.area : "") : ""}`,
													)
													.join("\n");
												try {
													await navigator.clipboard.writeText(text);
													showToast("Stop list copied");
												} catch {
													showToast("Copy was blocked by the browser");
												}
											}}
										>
											Copy stop list
										</button>
										<button
											disabled={!stops.length}
											onClick={() => {
												setRoute(new Set());
												showToast("Route cleared");
											}}
										>
											Clear route
										</button>
									</div>
								</div>
								<div className="card">
									<ol className="stops">
										<li className="home">
											<span>
												<b>{warehouse(sites).name}</b>
												<br />
												<span className="muted small">{warehouse(sites).address}</span>
											</span>
											<span className="km">Start</span>
										</li>
										{stops.map((r, i) => (
											<li key={r.id}>
												<span>
													<b>{r.name}</b>
													<br />
													<span className="muted small">{r.address || r.area}</span>
												</span>
												<span className="km">{summary.legs[i]?.toFixed(1)} mi</span>
											</li>
										))}
									</ol>
								</div>
							</div>
						</section>

						<section className="sec two" id="sec-todo">
							<div>
								<div className="sechd" style={{ marginBottom: 6 }}>
									<h2>Team to-do</h2>
									<span className="note">Replies go out from your connected inbox</span>
								</div>
								<div className="chips">
									{Object.entries(TDL)
										.filter(
											([k]) =>
												k === "all" ||
												todoList.filter((x) => x.kind === k).length,
										)
										.map(([k, label]) => (
											<button
												key={k}
												className={`chip${tdF === k ? " on" : ""}`}
												onClick={() => setTdF(k)}
											>
												{label}{" "}
												{k === "all"
													? todoList.length
													: todoList.filter((x) => x.kind === k).length}
											</button>
										))}
								</div>
								<div className="attn">
									{filteredTodos.length ? (
										filteredTodos.slice(0, tdMore ? 200 : 8).map((x) =>
											x.kind === "ship" ? (
												<div className="card ac" key={x.s.id}>
													<span>
														<span className="tag b">{TDL.ship}</span>
													</span>
													<b>{x.title}</b>
													<p>
														{x.why}
														{x.s.ref ? ` · ${x.s.ref}` : ""}
													</p>
													<div className="row">
														<button
															className="sm"
															onClick={() => {
																setShipment(x.s);
																setDialog("check");
															}}
														>
															Check in
														</button>
													</div>
												</div>
											) : (
												<div className="card ac" key={x.r.id + x.kind}>
													<span>
														<span className={`tag ${TDT[x.kind]}`}>{TDL[x.kind]}</span>
													</span>
													<b>{x.r.name}</b>
													<span className="muted small">
														{x.r.city} · {x.r.owner || "No owner"} · last touch{" "}
														{fmtD(x.r.lastTouch)}
													</span>
													<p>{x.why}</p>
													<div className="row">
														{x.r.email ? (
															<button
																className="sm"
																onClick={() => {
																	setAccount(x.r);
																	setMailKind(x.kind);
																	setDialog("mail");
																}}
															>
																Reply by email
															</button>
														) : null}
														<button
															className="sm"
															onClick={() => {
																setAccount(x.r);
																setDialog("account");
															}}
														>
															Open
														</button>
														<button
															className="sm"
															onClick={() =>
																saveAccount(
																	{
																		...x.r,
																		waitingOn: "them",
																		lastTouch: today(),
																		updatedAt: today(),
																		updatedBy: me,
																		log: [
																			...(x.r.log || []),
																			{
																				at: Date.now(),
																				by: me,
																				type: "handled",
																				text: "Marked handled",
																			},
																		],
																	},
																	"Marked handled",
																)
															}
														>
															Mark handled
														</button>
													</div>
												</div>
											),
										)
									) : (
										<div className="empty">
											Replies owed, follow-ups due and shipments to confirm show up
											here. Nothing needs you right now.
										</div>
									)}
									{filteredTodos.length > 8 ? (
										<button
											style={{ gridColumn: "1/-1", justifyContent: "center" }}
											onClick={() => setTdMore((v) => !v)}
										>
											{tdMore ? "Show fewer" : `Show all ${filteredTodos.length}`}
										</button>
									) : null}
								</div>
								<p className="muted small">
									{gmailOk
										? "Gmail connected. Sending happens only when you press Send."
										: "Sending isn't available here: connect Gmail, then reload."}
								</p>
							</div>
							<div>
								<div className="sechd" style={{ marginBottom: 6 }}>
									<h2>Pipeline</h2>
									<span className="note">accounts per stage</span>
								</div>
								<div className="card pcard">
									<span className="seg">
										{["LA", "NYC", "SF", "All"].map((c) => (
											<button
												key={c}
												className={cityP === c ? "on" : ""}
												aria-pressed={cityP === c}
												onClick={() => setCityP(c)}
											>
												{c}
											</button>
										))}
									</span>
									<div className="pipe">
										{STAGES.map((s) => {
											const n = pipeSet.filter((r) => r.stage === s).length;
											return (
												<div className="prow" key={s}>
													<span>{s}</span>
													<div className="pbar">
														<i
															style={{
																width: `${(n / pipeMax) * 100}%`,
																background: SC[s],
															}}
														/>
													</div>
													<span>{n}</span>
												</div>
											);
										})}
									</div>
								</div>
							</div>
						</section>

						<section className="sec" id="sec-accounts">
							<div className="sechd">
								<h2>All accounts</h2>
								<span className="note">click a row to open it</span>
							</div>
							<div className="filters">
								<input
									type="search"
									placeholder="Search name, area, notes"
									aria-label="Search"
									value={q}
									onChange={(e) => setQ(e.target.value)}
								/>
								<select
									aria-label="City"
									value={fcity}
									onChange={(e) => setFcity(e.target.value)}
								>
									<option value="">All cities</option>
									{CITIES.map((c) => (
										<option key={c}>{c}</option>
									))}
								</select>
								<select
									aria-label="Stage"
									value={fstage}
									onChange={(e) => setFstage(e.target.value)}
								>
									<option value="">All stages</option>
									{STAGES.map((s) => (
										<option key={s}>{s}</option>
									))}
								</select>
								<select
									aria-label="Owner"
									value={fowner}
									onChange={(e) => setFowner(e.target.value)}
								>
									<option value="">All owners</option>
									{owners.map((o) => (
										<option key={o}>{o}</option>
									))}
								</select>
							</div>
							<div className="card scroll">
								<table className="stack">
									<thead>
										<tr>
											<th>Account</th>
											<th>City</th>
											<th>Stage</th>
											<th>Owner</th>
											<th>Last touch</th>
											<th>Next step</th>
										</tr>
									</thead>
									<tbody>
										{tableRows.length ? (
											tableRows.map((r) => (
												<tr
													key={r.id}
													onClick={() => {
														setAccount(r);
														setDialog("account");
													}}
												>
													<td data-l="Account">
														<b>{r.name}</b>
														{r.area ? (
															<>
																<br />
																<span className="muted small">{r.area}</span>
															</>
														) : null}
													</td>
													<td data-l="City">
														{r.city}
														{r.verified === false ? (
															<span className="muted small"> (guess)</span>
														) : null}
													</td>
													<td data-l="Stage">
														<Pill s={r.stage} />
													</td>
													<td data-l="Owner">{r.owner}</td>
													<td className="d" data-l="Last touch">
														{fmtD(r.lastTouch)}
													</td>
													<td data-l="Next step">{r.nextStep}</td>
												</tr>
											))
										) : (
											<tr>
												<td colSpan={6} className="muted">
													No accounts match these filters. Clear the search or pick
													"All" to see everything.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>
							<p className="muted small">
								{tableRows.length} of {all.length} shown.
							</p>
						</section>

						<section className="sec" id="sec-cust">
							<div className="sechd">
								<h2>Customers</h2>
								<span className="note">Add or remove wholesale accounts</span>
								<div className="r">
									<button
										id="scan"
										className="pri sm"
										disabled={scanning}
										onClick={async () => {
											if (!customers.filter((r) => !r.wholesaleManual).length) {
												setScanStat(
													"No customers to scan. Import a Shopify CSV first.",
												);
												return;
											}
											setScanning(true);
											setScanStat("Scanning…");
											try {
												const result = await api<{
													scanned: number;
													found: number;
													state: WholesaleState;
												}>("/api/wholesale/scan", { method: "POST" });
												setState(result.state);
												setScanStat(
													`Scanned ${result.scanned} customers, found ${result.found} wholesale accounts. Check them below.`,
												);
											} catch (err) {
												setScanStat(
													`Scan stopped: ${err instanceof Error ? err.message : err}`,
												);
											} finally {
												setScanning(false);
											}
										}}
									>
										Scan for wholesale accounts
									</button>
								</div>
							</div>
							<p className="muted small">{scanStat}</p>
							<div className="filters">
								<input
									type="search"
									placeholder="Search customers"
									aria-label="Search customers"
									value={cq}
									onChange={(e) => setCq(e.target.value)}
								/>
							</div>
							<div className="card scroll" style={{ maxHeight: 420, overflow: "auto" }}>
								<table>
									<thead>
										<tr>
											<th>Customer</th>
											<th>Orders</th>
											<th>Spent</th>
											<th>Why</th>
											<th>Wholesale</th>
										</tr>
									</thead>
									<tbody>
										{custRows.length ? (
											custRows.slice(0, 300).map((r) => (
												<tr key={r.id}>
													<td>
														<b>{r.name}</b>
														<br />
														<span className="muted small">{r.email}</span>
													</td>
													<td>{r.orders ?? ""}</td>
													<td>
														{r.spent
															? `$${Math.round(r.spent).toLocaleString()}`
															: ""}
													</td>
													<td className="muted small">{r.wholesaleWhy}</td>
													<td>
														<button
															className={`sm${r.wholesale ? " pri" : ""}`}
															onClick={() =>
																saveAccount(
																	{
																		...r,
																		wholesale: !r.wholesale,
																		wholesaleManual: true,
																		wholesaleWhy: "Set by hand",
																		manualWholesale: true,
																	} as WholesaleCustomer & {
																		manualWholesale: boolean;
																	},
																	!r.wholesale
																		? "Added to wholesale"
																		: "Removed from wholesale",
																)
															}
														>
															{r.wholesale ? "Remove" : "Add"}
														</button>
													</td>
												</tr>
											))
										) : (
											<tr>
												<td colSpan={5} className="muted">
													Import a Shopify customer export to get started.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>
						</section>
					</div>
				</main>
			</div>

			<AccountDialog
				open={dialog === "account"}
				account={account}
				pos={accountPos}
				live={live}
				me={me}
				route={route}
				onClose={() => setDialog(null)}
				onMail={() => {
					setMailKind(
						account?.waitingOn === "us"
							? "reply"
							: account?.stage === "Outreach sent"
								? "follow"
								: "reply",
					);
					setDialog("mail");
				}}
				onRoute={() => {
					if (!account) return;
					setRoute((prev) => {
						const next = new Set(prev);
						if (next.has(account.id)) next.delete(account.id);
						else next.add(account.id);
						return next;
					});
					setDialog(null);
				}}
				onRemove={async () => {
					if (!account) return;
					await saveAccount(
						{
							...account,
							wholesale: false,
							wholesaleManual: true,
							wholesaleWhy: "Set by hand",
							manualWholesale: true,
						} as WholesaleCustomer & { manualWholesale: boolean },
						"Removed from wholesale",
					);
					setDialog(null);
				}}
				onSave={async (rec, who) => {
					if (who) {
						setMe(who);
						localStorage.setItem("wcrm-me", who);
					}
					await saveAccount(rec, account ? "Account saved" : "Account added");
					setDialog(null);
				}}
			/>
			<ShipDialog
				open={dialog === "ship"}
				shipment={shipment}
				sites={sites}
				accounts={all}
				draft={shipDraft}
				onClose={() => setDialog(null)}
				onPick={(key) =>
					pickOnMap((pos) => {
						shipDraft.current[key] = {
							name: `Pin ${pos.lat},${pos.lng}`,
							lat: pos.lat,
							lng: pos.lng,
							ref: "custom",
						};
						setDialog("ship");
					}, true)
				}
				onSave={async (rec) => {
					await api("/api/wholesale/shipments", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify(rec),
					});
					await reload();
					showToast(shipment ? "Shipment saved" : "Shipment logged");
					setDialog(null);
				}}
			/>
			<CheckDialog
				open={dialog === "check"}
				shipment={shipment}
				sites={sites}
				accounts={all}
				checkPos={checkPos}
				me={me}
				onClose={() => setDialog(null)}
				onPick={() =>
					pickOnMap((pos) => {
						checkPos.current = pos;
						setDialog("check");
					}, true)
				}
				onSave={async (rec) => {
					await api("/api/wholesale/shipments", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify(rec),
					});
					await reload();
					showToast("Check-in added");
					setDialog(null);
				}}
			/>
			<SiteDialog
				open={dialog === "site"}
				site={site}
				pos={sitePos}
				me={me}
				onClose={() => setDialog(null)}
				onPick={(draft) =>
					pickOnMap((pos) => {
						setSite(draft);
						setSitePos(pos);
						setDialog("site");
					}, true)
				}
				onSave={async (rec) => {
					await api("/api/wholesale/sites", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify(rec),
					});
					await reload();
					showToast("Site saved");
					setDialog(null);
				}}
			/>
			<MailDialog
				open={dialog === "mail"}
				account={account}
				kind={mailKind}
				me={me}
				gmailOk={gmailOk}
				onClose={() => setDialog(null)}
				onDone={async () => {
					await reload();
				}}
				toast={showToast}
			/>
			{dialog === "welcome" ? (
				<dialog open className="wcrm-dialog">
					<div className="dlg">
						<h3>Find your wholesale accounts</h3>
						<p>
							{customers.length
								? `Claude can check your ${customers.length} customers and mark the wholesale accounts.`
								: "Import your Shopify customer export, then Claude can mark the wholesale accounts."}
						</p>
						<div className="btns">
							{customers.length ? (
								<button
									className="pri"
									onClick={() => {
										setDialog(null);
										document.getElementById("sec-cust")?.scrollIntoView();
										document.getElementById("scan")?.click();
									}}
								>
									Scan customers
								</button>
							) : null}
							<button
								onClick={() => {
									setDialog(null);
									csvRef.current?.click();
								}}
							>
								Import Shopify CSV
							</button>
							<button onClick={() => setDialog(null)}>Not now</button>
						</div>
					</div>
				</dialog>
			) : null}
			<div className={`toast${toast ? " on" : ""}`}>{toast}</div>
		</div>
	);
}

function placeOpts(sites: WholesaleSite[], accounts: WholesaleCustomer[]) {
	return [
		...sites.filter(hasCoords).map((s) => [`site:${s.id}`, `◆ ${s.name}`] as const),
		...accounts
			.filter(hasCoords)
			.map((r) => [`account:${r.id}`, `${r.name} (account)`] as const),
		["custom", "Pick on map…"] as const,
	];
}

function placeOf(
	v: string,
	sites: WholesaleSite[],
	accounts: WholesaleCustomer[],
	cur: Place | null,
): Place | null {
	if (!v) return null;
	const [k, id] = v.split(":");
	if (k === "site") {
		const s = sites.find((x) => x.id === id);
		return s && hasCoords(s)
			? { name: s.short || s.name, lat: s.lat, lng: s.lng, ref: v }
			: null;
	}
	if (k === "account") {
		const r = accounts.find((x) => x.id === id);
		return r && hasCoords(r)
			? { name: r.name, lat: r.lat, lng: r.lng, ref: v }
			: null;
	}
	return cur;
}

function AccountDialog({
	open,
	account,
	pos,
	live,
	me,
	route,
	onClose,
	onMail,
	onRoute,
	onRemove,
	onSave,
}: {
	open: boolean;
	account: WholesaleCustomer | null;
	pos: { lat: number; lng: number } | null;
	live: boolean;
	me: string;
	route: Set<string>;
	onClose: () => void;
	onMail: () => void;
	onRoute: () => void;
	onRemove: () => void;
	onSave: (rec: WholesaleCustomer, who: string) => Promise<void>;
}) {
	const d = account || {
		stage: "Outreach sent",
		waitingOn: "them",
		city: "LA",
		approx: true,
	};
	const [err, setErr] = useState("");
	if (!open) return null;
	return (
		<dialog open onClick={(e) => e.target === e.currentTarget && onClose()}>
			<form
				className="dlg"
				onSubmit={async (e: FormEvent<HTMLFormElement>) => {
					e.preventDefault();
					const fd = new FormData(e.currentTarget);
					const lat = parseFloat(String(fd.get("lat") || ""));
					const lng = parseFloat(String(fd.get("lng") || ""));
					const who = String(fd.get("owner") || "").trim();
					const old = account;
					let rec = {
						...(old || {
							id: "",
							email: "",
							name: "",
							company: "",
							tags: "",
							orders: 0,
							orderIds: [],
							spent: 0,
							stage: "Outreach sent",
							waitingOn: "them",
							owner: "",
							city: "LA",
							area: "",
							address: "",
							lat: null,
							lng: null,
							approx: true,
							nextStep: "",
							notes: "",
							lastTouch: today(),
							firstContact: today(),
							source: "Added in portal",
							orderedAt: "",
							updatedAt: today(),
							updatedBy: "",
							thread: "",
							log: [],
							verified: null,
							wholesale: true,
							wholesaleManual: true,
							wholesaleWhy: "Set by hand",
							shopifyCustomerId: null,
						}),
						name: String(fd.get("name") || "").trim(),
						stage: String(fd.get("stage") || "Outreach sent"),
						waitingOn: String(fd.get("wait") || "them"),
						owner: who,
						city: String(fd.get("city") || "LA"),
						area: String(fd.get("area") || "").trim(),
						address: String(fd.get("addr") || "").trim(),
						lat: Number.isNaN(lat) ? null : lat,
						lng: Number.isNaN(lng) ? null : lng,
						nextStep: String(fd.get("next") || "").trim(),
						notes: String(fd.get("notes") || ""),
						email: String(fd.get("email") || "").trim(),
						updatedAt: today(),
						updatedBy: who || "team",
						source: old?.source || "Added in portal",
						firstContact: old?.firstContact || today(),
					} as WholesaleCustomer;
					if (!old || old.lat !== rec.lat || old.lng !== rec.lng) rec.approx = true;
					if (!old) {
						rec.wholesale = true;
						rec.wholesaleManual = true;
					}
					rec = stampOrder(old?.stage, rec);
					if (
						!old ||
						["stage", "waitingOn", "nextStep", "notes"].some(
							(k) => old[k as keyof WholesaleCustomer] !== rec[k as keyof WholesaleCustomer],
						)
					)
						rec.lastTouch = today();
					if (!old?.email && rec.email)
						rec.thread = `https://mail.google.com/mail/#search/${encodeURIComponent(rec.email)}`;
					try {
						await onSave(rec, who);
					} catch (error) {
						setErr(error instanceof Error ? error.message : String(error));
					}
				}}
			>
				<h3>{account ? account.name : "Add an account"}</h3>
				<div className="links">
					{account ? <Pill s={account.stage} /> : null}
					{safeUrl(account?.thread) ? (
						<a href={account!.thread} target="_blank" rel="noopener">
							Email thread
						</a>
					) : null}
					{account?.address && !/not given/.test(account.address) ? (
						<a
							href={`https://www.google.com/maps/search/${encodeURIComponent(account.address)}`}
							target="_blank"
							rel="noopener"
						>
							Google Maps
						</a>
					) : null}
					{account ? (
						<span className="muted small">
							First contact {fmtD(account.firstContact)} · via {account.source || ""}
						</span>
					) : (
						<span className="muted small">
							Tip: use "Place a pin" on the map to drop the location.
						</span>
					)}
				</div>
				<label>
					Name
					<input name="name" required defaultValue={account?.name || ""} />
				</label>
				<div className="f2">
					<label>
						Stage
						<select name="stage" defaultValue={d.stage}>
							{STAGES.map((s) => (
								<option key={s}>{s}</option>
							))}
						</select>
					</label>
					<label>
						Whose move
						<select name="wait" defaultValue={d.waitingOn || "them"}>
							<option value="them">Theirs</option>
							<option value="us">Ours</option>
						</select>
					</label>
				</div>
				<div className="f2">
					<label>
						Owner
						<input name="owner" defaultValue={account?.owner || me} />
					</label>
					<label>
						City
						<select name="city" defaultValue={d.city || "LA"}>
							{CITIES.map((c) => (
								<option key={c}>{c}</option>
							))}
						</select>
					</label>
				</div>
				<label>
					Neighborhood
					<input name="area" defaultValue={account?.area || ""} />
				</label>
				<label>
					Street address
					<input name="addr" defaultValue={account?.address || ""} />
				</label>
				<div className="f2">
					<label>
						Latitude
						<input
							name="lat"
							inputMode="decimal"
							defaultValue={pos ? pos.lat : hasCoords(account) ? account!.lat : ""}
						/>
					</label>
					<label>
						Longitude
						<input
							name="lng"
							inputMode="decimal"
							defaultValue={pos ? pos.lng : hasCoords(account) ? account!.lng : ""}
						/>
					</label>
				</div>
				<label>
					Next step
					<input name="next" defaultValue={account?.nextStep || ""} />
				</label>
				<label>
					Notes
					<textarea name="notes" defaultValue={account?.notes || ""} />
				</label>
				<label>
					Contact email
					<input name="email" type="email" defaultValue={account?.email || ""} />
				</label>
				<div>
					{(account?.log || [])
						.slice(-6)
						.reverse()
						.map((l) => (
							<p className="log" key={l.at}>
								{fmtT(l.at)} · {l.by} · {l.type}: {(l.text || "").split("\n")[0].slice(0, 90)}
							</p>
						))}
				</div>
				<p className="meta">
					{account
						? `Last edited ${account.updatedAt ? fmtD(account.updatedAt) : ""} by ${account.updatedBy || "unknown"}${account.approx ? " · pin placed by hand from the address" : ""}`
						: ""}
				</p>
				<div className="err">
					{err ||
						(!live
							? "Shared saving isn't available in this view, so edits won't reach the team."
							: "")}
				</div>
				<div className="btns">
					<button className="pri" type="submit">
						Save
					</button>
					{account?.email ? (
						<button type="button" onClick={onMail}>
							Email from Gmail
						</button>
					) : null}
					{account && hasCoords(account) ? (
						<button type="button" onClick={onRoute}>
							{route.has(account.id) ? "Remove from route" : "Add to route"}
						</button>
					) : null}
					{account ? (
						<button type="button" onClick={onRemove}>
							Remove from wholesale
						</button>
					) : null}
					<button type="button" onClick={onClose}>
						Close
					</button>
				</div>
			</form>
		</dialog>
	);
}

function ShipDialog({
	open,
	shipment,
	sites,
	accounts,
	draft,
	onClose,
	onPick,
	onSave,
}: {
	open: boolean;
	shipment: WholesaleShipment | null;
	sites: WholesaleSite[];
	accounts: WholesaleCustomer[];
	draft: { current: { from: Place | null; to: Place | null } };
	onClose: () => void;
	onPick: (key: "from" | "to") => void;
	onSave: (rec: WholesaleShipment) => Promise<void>;
}) {
	const [err, setErr] = useState("");
	if (!open) return null;
	const d = shipment || {
		mode: "LTL",
		status: "Booked",
		from: placeOf(sites[0] ? `site:${sites[0].id}` : "", sites, accounts, null),
		to: null,
	};
	if (!draft.current.from) draft.current.from = d.from;
	if (!draft.current.to) draft.current.to = d.to;
	const opts = placeOpts(sites, accounts);
	return (
		<dialog open onClick={(e) => e.target === e.currentTarget && onClose()}>
			<form
				className="dlg"
				onSubmit={async (e) => {
					e.preventDefault();
					const fd = new FormData(e.currentTarget);
					const from = placeOf(
						String(fd.get("from") || ""),
						sites,
						accounts,
						draft.current.from,
					);
					const to = placeOf(
						String(fd.get("to") || ""),
						sites,
						accounts,
						draft.current.to,
					);
					if (!from || !to) {
						setErr("Choose where it's coming from and going to.");
						return;
					}
					const tu = String(fd.get("track") || "").trim();
					if (tu && !safeUrl(tu)) {
						setErr("Tracking link must start with https://");
						return;
					}
					const rec: WholesaleShipment = {
						id: shipment?.id || "",
						from,
						to,
						carrier: String(fd.get("carrier") || "").trim(),
						mode: String(fd.get("mode") || "LTL"),
						ref: String(fd.get("ref") || "").trim(),
						pallets: String(fd.get("pallets") || "").trim(),
						contents: String(fd.get("contents") || "").trim(),
						pickupAt: fromInput(String(fd.get("pickup") || "")),
						etaAt: fromInput(String(fd.get("eta") || "")),
						deliveredAt: fromInput(String(fd.get("delivered") || "")),
						status: String(fd.get("status") || "Booked"),
						trackUrl: tu,
						notes: String(fd.get("notes") || ""),
						checkins: shipment?.checkins || [],
						updatedBy: "team",
						updatedAt: Date.now(),
					};
					if (rec.deliveredAt && rec.status !== "Delivered") rec.status = "Delivered";
					try {
						await onSave(rec);
					} catch (error) {
						setErr(error instanceof Error ? error.message : String(error));
					}
				}}
			>
				<h3>{shipment ? laneName(shipment) : "Log a shipment"}</h3>
				<div className="f2">
					<label>
						From
						<select
							name="from"
							defaultValue={d.from?.ref || ""}
							onChange={(e) => {
								if (e.target.value === "custom") onPick("from");
							}}
						>
							<option value="">Choose…</option>
							{opts.map(([v, l]) => (
								<option key={v} value={v}>
									{l}
								</option>
							))}
						</select>
					</label>
					<label>
						To
						<select
							name="to"
							defaultValue={d.to?.ref || ""}
							onChange={(e) => {
								if (e.target.value === "custom") onPick("to");
							}}
						>
							<option value="">Choose…</option>
							{opts.map(([v, l]) => (
								<option key={v} value={v}>
									{l}
								</option>
							))}
						</select>
					</label>
				</div>
				<div className="f2">
					<label>
						Carrier or broker
						<input name="carrier" placeholder="Carrier name" defaultValue={shipment?.carrier || ""} />
					</label>
					<label>
						Mode
						<select name="mode" defaultValue={shipment?.mode || "LTL"}>
							{SHIP_MODES.map((m) => (
								<option key={m}>{m}</option>
							))}
						</select>
					</label>
				</div>
				<div className="f2">
					<label>
						BOL / PRO #
						<input name="ref" defaultValue={shipment?.ref || ""} />
					</label>
					<label>
						Pallets
						<input name="pallets" inputMode="numeric" defaultValue={shipment?.pallets || ""} />
					</label>
				</div>
				<label>
					What's on it
					<input
						name="contents"
						placeholder="10 cases of SKU-001"
						defaultValue={shipment?.contents || ""}
					/>
				</label>
				<div className="f2">
					<label>
						Pickup
						<input name="pickup" type="datetime-local" defaultValue={toLocalInput(shipment?.pickupAt)} />
					</label>
					<label>
						ETA
						<input name="eta" type="datetime-local" defaultValue={toLocalInput(shipment?.etaAt)} />
					</label>
				</div>
				<div className="f2">
					<label>
						Status
						<select name="status" defaultValue={shipment?.status || "Booked"}>
							{SSTAT.map((s) => (
								<option key={s}>{s}</option>
							))}
						</select>
					</label>
					<label>
						Delivered at
						<input
							name="delivered"
							type="datetime-local"
							defaultValue={toLocalInput(shipment?.deliveredAt)}
						/>
					</label>
				</div>
				<label>
					Tracking link (https)
					<input name="track" type="url" defaultValue={shipment?.trackUrl || ""} />
				</label>
				<label>
					Notes
					<textarea name="notes" defaultValue={shipment?.notes || ""} />
				</label>
				<div className="err">{err}</div>
				<div className="btns">
					<button className="pri" type="submit">
						Save
					</button>
					<button type="button" onClick={onClose}>
						Close
					</button>
				</div>
			</form>
		</dialog>
	);
}

function CheckDialog({
	open,
	shipment,
	sites,
	accounts,
	checkPos,
	me,
	onClose,
	onPick,
	onSave,
}: {
	open: boolean;
	shipment: WholesaleShipment | null;
	sites: WholesaleSite[];
	accounts: WholesaleCustomer[];
	checkPos: { current: { lat: number; lng: number } | null };
	me: string;
	onClose: () => void;
	onPick: () => void;
	onSave: (rec: WholesaleShipment) => Promise<void>;
}) {
	const [err, setErr] = useState("");
	if (!open || !shipment) return null;
	return (
		<dialog open onClick={(e) => e.target === e.currentTarget && onClose()}>
			<form
				className="dlg"
				onSubmit={async (e) => {
					e.preventDefault();
					const fd = new FormData(e.currentTarget);
					const at = fromInput(String(fd.get("at") || "")) || Date.now();
					const where = String(fd.get("where") || "");
					const pl =
						where === "custom"
							? checkPos.current
							: placeOf(where, sites, accounts, null);
					const ck = {
						at,
						note: String(fd.get("note") || "").trim(),
						by: me,
						...(pl && hasCoords(pl) ? { lat: pl.lat, lng: pl.lng } : {}),
					};
					const st = String(fd.get("status") || shipment.status);
					const rec: WholesaleShipment = {
						...shipment,
						checkins: [...(shipment.checkins || []), ck],
						status: st,
						updatedBy: me,
						updatedAt: Date.now(),
					};
					if (st === "Picked up" && !shipment.pickupAt) rec.pickupAt = at;
					if (st === "Delivered" && !shipment.deliveredAt) rec.deliveredAt = at;
					try {
						await onSave(rec);
					} catch (error) {
						setErr(error instanceof Error ? error.message : String(error));
					}
				}}
			>
				<h3>Check in: {laneName(shipment)}</h3>
				<label>
					What's happening
					<input name="note" required placeholder="Picked up, 20 pallets loaded" />
				</label>
				<div className="f2">
					<label>
						Status now
						<select
							name="status"
							defaultValue={shipment.status === "Booked" ? "Picked up" : shipment.status}
						>
							{SSTAT.map((s) => (
								<option key={s}>{s}</option>
							))}
						</select>
					</label>
					<label>
						When
						<input name="at" type="datetime-local" defaultValue={toLocalInput(Date.now())} />
					</label>
				</div>
				<label>
					Where (optional)
					<select
						name="where"
						defaultValue=""
						onChange={(e) => {
							if (e.target.value === "custom") onPick();
						}}
					>
						<option value="">Unknown / don't place</option>
						{placeOpts(sites, accounts).map(([v, l]) => (
							<option key={v} value={v}>
								{l}
							</option>
						))}
					</select>
				</label>
				<p className="meta">
					Choose "Pick on map…" to click the truck's spot; leave it as unknown otherwise.
				</p>
				<div className="err">{err}</div>
				<div className="btns">
					<button className="pri" type="submit">
						Add check-in
					</button>
					<button type="button" onClick={onClose}>
						Close
					</button>
				</div>
			</form>
		</dialog>
	);
}

function SiteDialog({
	open,
	site,
	pos,
	me,
	onClose,
	onPick,
	onSave,
}: {
	open: boolean;
	site: WholesaleSite | null;
	pos: { lat: number; lng: number } | null;
	me: string;
	onClose: () => void;
	onPick: (draft: WholesaleSite) => void;
	onSave: (rec: WholesaleSite) => Promise<void>;
}) {
	const [err, setErr] = useState("");
	if (!open) return null;
	return (
		<dialog open onClick={(e) => e.target === e.currentTarget && onClose()}>
			<form
				className="dlg"
				onSubmit={async (e) => {
					e.preventDefault();
					const fd = new FormData(e.currentTarget);
					const lat = parseFloat(String(fd.get("lat") || ""));
					const lng = parseFloat(String(fd.get("lng") || ""));
					const rec: WholesaleSite = {
						id: site?.id || "",
						name: String(fd.get("name") || "").trim(),
						short: site?.short || "",
						kind: String(fd.get("kind") || "Warehouse"),
						contact: String(fd.get("contact") || "").trim(),
						address: String(fd.get("address") || "").trim(),
						lat: Number.isNaN(lat) ? null : lat,
						lng: Number.isNaN(lng) ? null : lng,
						approx:
							!site || site.lat !== (Number.isNaN(lat) ? null : lat) || site.lng !== (Number.isNaN(lng) ? null : lng)
								? false
								: site.approx,
						updatedBy: me,
						updatedAt: Date.now(),
					};
					try {
						await onSave(rec);
					} catch (error) {
						setErr(error instanceof Error ? error.message : String(error));
					}
				}}
			>
				<h3>{site?.name || "Add a site"}</h3>
				<label>
					Name
					<input name="name" required defaultValue={site?.name || ""} />
				</label>
				<div className="f2">
					<label>
						Kind
						<select name="kind" defaultValue={site?.kind || "Warehouse"}>
							{SITE_KINDS.map((k) => (
								<option key={k}>{k}</option>
							))}
						</select>
					</label>
					<label>
						Contact
						<input name="contact" defaultValue={site?.contact || ""} />
					</label>
				</div>
				<label>
					Address
					<input name="address" defaultValue={site?.address || ""} />
				</label>
				<div className="f2">
					<label>
						Latitude
						<input
							name="lat"
							inputMode="decimal"
							defaultValue={pos ? pos.lat : hasCoords(site) ? site!.lat : ""}
						/>
					</label>
					<label>
						Longitude
						<input
							name="lng"
							inputMode="decimal"
							defaultValue={pos ? pos.lng : hasCoords(site) ? site!.lng : ""}
						/>
					</label>
				</div>
				<div className="err">{err}</div>
				<div className="btns">
					<button className="pri" type="submit">
						Save
					</button>
					<button
						type="button"
						onClick={(e) => {
							const form = (e.currentTarget as HTMLButtonElement).form;
							if (!form) return;
							const fd = new FormData(form);
							onPick({
								id: site?.id || "",
								name: String(fd.get("name") || ""),
								short: site?.short || "",
								kind: String(fd.get("kind") || "Warehouse"),
								contact: String(fd.get("contact") || ""),
								address: String(fd.get("address") || ""),
								lat: site?.lat ?? null,
								lng: site?.lng ?? null,
								approx: site?.approx ?? false,
								updatedBy: me,
								updatedAt: Date.now(),
							});
						}}
					>
						Pick on map
					</button>
					<button type="button" onClick={onClose}>
						Close
					</button>
				</div>
			</form>
		</dialog>
	);
}

function MailDialog({
	open,
	account,
	kind,
	me,
	gmailOk,
	onClose,
	onDone,
	toast,
}: {
	open: boolean;
	account: WholesaleCustomer | null;
	kind: string;
	me: string;
	gmailOk: boolean;
	onClose: () => void;
	onDone: () => Promise<void>;
	toast: (msg: string) => void;
}) {
	const [err, setErr] = useState("");
	if (!open || !account) return null;
	const w = me;
	const tpl = TPL[kind as keyof typeof TPL] || TPL.reply;
	async function send(draft: boolean, form: HTMLFormElement) {
		const fd = new FormData(form);
		setErr(draft ? "Saving draft…" : "Sending…");
		try {
			await api("/api/wholesale/mail", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					id: account!.id,
					to: String(fd.get("to") || ""),
					subject: String(fd.get("subject") || ""),
					message: String(fd.get("body") || ""),
					draft,
					stage: String(fd.get("stage") || account!.stage),
					nextStep: String(fd.get("next") || ""),
					by: me,
				}),
			});
			await onDone();
			toast(draft ? "Draft saved in Gmail" : "Sent from Gmail");
			setErr(draft ? "Saved as a draft in Gmail." : "Sent from Gmail");
			if (!draft) window.setTimeout(onClose, 1800);
		} catch (error) {
			setErr(
				`Couldn't ${draft ? "save" : "send"}: ${error instanceof Error ? error.message : error}`,
			);
		}
	}
	return (
		<dialog open onClick={(e) => e.target === e.currentTarget && onClose()}>
			<form
				className="dlg"
				onSubmit={(e) => {
					e.preventDefault();
					send(false, e.currentTarget);
				}}
			>
				<h3>
					{kind === "reply" ? "Reply to " : "Email "}
					{account.name}
				</h3>
				<div className="meta">
					This starts a new email. {account.nextStep ? `To do: ${account.nextStep}` : ""}
				</div>
				<label>
					To
					<input name="to" type="email" required defaultValue={account.email || ""} />
				</label>
				<label>
					Subject
					<input name="subject" defaultValue={`Wholesale for ${account.name}`} />
				</label>
				<label>
					Message
					<textarea name="body" style={{ minHeight: 200 }} required defaultValue={tpl(account, w)} />
				</label>
				<p className="meta">Your Gmail signature is added automatically.</p>
				<div className="f2">
					<label>
						After sending, set stage
						<select
							name="stage"
							defaultValue={kind === "follow" ? "Followed up" : account.stage}
						>
							{STAGES.map((s) => (
								<option key={s}>{s}</option>
							))}
						</select>
					</label>
					<label>
						Next step
						<input
							name="next"
							defaultValue={kind === "feedback" ? "Wait for feedback" : "Wait for reply"}
						/>
					</label>
				</div>
				<div className="err">
					{err || (!gmailOk ? "Sending isn't available here: connect Gmail, then reload." : "")}
				</div>
				<div className="btns">
					<button className="pri" type="submit" disabled={!gmailOk}>
						Send from Gmail
					</button>
					<button
						type="button"
						disabled={!gmailOk}
						onClick={(e) => {
							const form = (e.currentTarget as HTMLButtonElement).form;
							if (form) send(true, form);
						}}
					>
						Save as draft
					</button>
					<button type="button" onClick={onClose}>
						Cancel
					</button>
				</div>
			</form>
		</dialog>
	);
}
