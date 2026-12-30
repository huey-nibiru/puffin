"use client";

import Link from "next/link";
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { UserMenu } from "@/app/home/desk/user-menu";
import {
	PREFS_EVENT,
	readPresence,
	type Presence,
} from "@/app/home/desk/desk-prefs";
import { OperationsMap } from "./map";
import {
	CARRIERS,
	KPI_LABELS,
	MODS,
	PO_LABELS,
	PO_STEPS,
	PRESETS,
} from "@/lib/operations/constants";
import { today } from "@/lib/operations/dates";
import {
	f0,
	f2,
	fq,
	parseEmails,
	perU,
	qtyU,
	slug,
	trackUrl,
	usd,
	usd0,
} from "@/lib/operations/format";
import {
	allSigned,
	approvalsOf,
	approverKey,
	bottles,
	bySup,
	calc,
	flavorCost,
	flavorList,
	fullCost,
	mailBody,
	mailSubject,
	navLabel,
	navList,
	openPoQty,
	overageOf,
	packCost,
	packs,
	poTotal,
	priceOf,
} from "@/lib/operations/rules";
import type {
	OpsFlavor,
	OpsIngredient,
	OpsPo,
	OpsState,
	OpsView,
	OutboundOrder,
} from "@/lib/operations/types";

type ThreadState = {
	msgs: Array<{ id: string; from: string; date: string; body: string }>;
	err?: string;
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
	const res = await fetch(url, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...(init?.headers || {}),
		},
	});
	const data = (await res.json()) as T & { error?: string };
	if (!res.ok) throw new Error(data.error || "Request failed");
	return data;
}

function shopInstallHref(shopDomain: string | null): string {
	const params = new URLSearchParams({ next: "/operations" });
	if (shopDomain) params.set("shop", shopDomain);
	return `/api/shopify/install?${params.toString()}`;
}

function shopifyItemHref(itemId: string): string {
	return `/api/operations/shopify-link?item=${encodeURIComponent(itemId)}`;
}

function shopifyPoHref(poId: string): string {
	return `/api/operations/shopify-link?po=${encodeURIComponent(poId)}`;
}

function isShopifyItem(itemId: string, item?: { shopifyVariantId?: string }): boolean {
	return Boolean(item?.shopifyVariantId) || /^v\d+$/.test(itemId);
}

function openShopify(href: string) {
	window.open(href, "_blank", "noopener,noreferrer");
}

function Pill({ status }: { status: string }) {
	const cls =
		status === "received"
			? "ok"
			: status === "cancelled"
				? "warn"
				: status === "draft"
					? "rev"
					: ["approved", "sent", "confirmed", "shipped"].includes(status)
						? "blue"
						: "";
	return <span className={`pill ${cls}`}>{PO_LABELS[status] || status}</span>;
}

export type OperationsAccount = {
	name: string;
	email: string;
	role: string;
	accountId: string;
	accountName: string;
	workspaces: Array<{ id: string; name: string; role: string }>;
};

export function OperationsPlanner({ user }: { user: OperationsAccount }) {
	const [state, setState] = useState<OpsState | null>(null);
	const [view, setView] = useState<OpsView>(() => {
		if (typeof window === "undefined") return "inv";
		const hash = location.hash.slice(1);
		return (["inv", "calc", "orders", "spend", "map", "setup"].includes(hash)
			? hash
			: "inv") as OpsView;
	});
	const [poId, setPoId] = useState<string | null>(null);
	const [flav, setFlav] = useState("all");
	const [editF, setEditF] = useState<string | null>(null);
	const [draftF, setDraftF] = useState<OpsFlavor | null>(null);
	const [toast, setToast] = useState("");
	const [syncLabel, setSyncLabel] = useState("Loading…");
	const [syncDot, setSyncDot] = useState("run");
	const [outbound, setOutbound] = useState<{
		list: OutboundOrder[];
		more: boolean;
	} | null>(null);
	const [threads, setThreads] = useState<Record<string, ThreadState>>({});
	const [led, setLed] = useState("");
	const [modal, setModal] = useState<{
		title: string;
		body: ReactNode;
		ok: () => void | Promise<void>;
		label?: string;
	} | null>(null);
	const [newIng, setNewIng] = useState("");
	const [newIngSup, setNewIngSup] = useState("");
	const [newSup, setNewSup] = useState("");
	const [reply, setReply] = useState("");
	const [ledgerDraft, setLedgerDraft] = useState({
		date: today(),
		sup: "",
		ref: "",
		desc: "",
		amount: "",
	});
	const [userMenuOpen, setUserMenuOpen] = useState(false);
	const [presence, setPresence] = useState<Presence>("online");
	const userMenuRef = useRef<HTMLDivElement | null>(null);
	const autoImportRef = useRef(false);

	const showToast = useCallback((text: string) => {
		setToast(text);
		window.setTimeout(() => setToast(""), 2600);
	}, []);

	const applyState = useCallback((next: OpsState) => {
		setState(next);
		setSyncDot("g");
		setSyncLabel(
			new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
		);
	}, []);

	const reload = useCallback(async () => {
		const next = await api<OpsState>("/api/operations/state");
		applyState(next);
		return next;
	}, [applyState]);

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
		const onHash = () => {
			const next = location.hash.slice(1);
			setView(
				(["inv", "calc", "orders", "spend", "map", "setup"].includes(next)
					? next
					: "inv") as OpsView,
			);
		};
		window.addEventListener("hashchange", onHash);
		const start = window.setTimeout(() => {
			reload()
				.then((next) => {
					if (
						autoImportRef.current ||
						!next.sync.shopConnected ||
						next.sync.lastImportedAt
					) {
						return;
					}
					autoImportRef.current = true;
					showToast("Importing from Shopify…");
					return api<{ state: OpsState; imported: number }>(
						"/api/operations/import",
						{ method: "POST" },
					).then((result) => {
						applyState(result.state);
						showToast(`Imported ${result.imported} variants`);
					});
				})
				.catch((error) => {
					setSyncDot("r");
					setSyncLabel("Error");
					showToast(error.message || String(error));
				});
		}, 0);
		const poll = window.setInterval(() => {
			reload().catch(() => {});
		}, 8000);
		return () => {
			window.removeEventListener("hashchange", onHash);
			window.clearTimeout(start);
			window.clearInterval(poll);
		};
	}, [applyState, reload, showToast]);

	const rows = useMemo(
		() =>
			state
				? calc({
						flavors: state.flavors,
						ings: state.ings,
						plan: state.plan,
						cfg: state.cfg,
						pos: state.pos,
					})
				: {},
		[state],
	);

	if (!state) {
		return (
			<div className="ops">
				<div className="app">
					<main>
						<div className="sheet">Loading operations planner…</div>
					</main>
				</div>
			</div>
		);
	}

	const cfg = state.cfg;
	const nav = navList(cfg);
	const activeView = nav.find((item) => item.v === view)?.on
		? view
		: nav.find((item) => item.on)?.v || "setup";
	const currency = cfg.currency || "USD";
	const money = (n: number) => usd(n, currency);
	const money0 = (n: number) => usd0(n, currency);
	const iname = (id: string) => state.ings[id]?.name || id;
	const sname = (id: string) => state.sups[id]?.name || "No vendor set";
	const mine = approverKey(cfg, state.me.email);
	const pos = Object.entries(state.pos).sort(
		(a, b) => (b[1].created || 0) - (a[1].created || 0),
	);
	const selectedPoId = poId && state.pos[poId] ? poId : pos[0]?.[0] || null;
	const selectedPo = selectedPoId ? state.pos[selectedPoId] : null;
	const needSign = pos.filter(([, po]) => po.status === "draft").length;
	const moving = pos.filter(([, po]) => po.status === "shipped").length;
	const groups = bySup(rows);
	const supplierSpend = Object.entries(groups)
		.map(([key, lines]) => [
			key,
			lines.reduce((sum, line) => sum + line.lbs * line.price, 0),
		] as const)
		.sort((a, b) => b[1] - a[1]);

	async function saveCfg(patch: Partial<typeof cfg>) {
		applyState(
			await api<OpsState>("/api/operations/config", {
				method: "PUT",
				body: JSON.stringify({ ...cfg, ...patch }),
			}),
		);
	}

	async function savePlanBottles(bottlesMap: Record<string, number>) {
		applyState(
			await api<OpsState>("/api/operations/plan", {
				method: "PUT",
				body: JSON.stringify({ bottles: bottlesMap }),
			}),
		);
	}

	async function saveIng(id: string, data: OpsIngredient) {
		applyState(
			await api<OpsState>("/api/operations/ingredients", {
				method: "PUT",
				body: JSON.stringify({ id, data }),
			}),
		);
	}

	function ask(
		title: string,
		body: ReactNode,
		ok: () => void | Promise<void>,
		label?: string,
	) {
		setModal({ title, body, ok, label });
	}

	function go(next: OpsView) {
		window.history.replaceState(null, "", `#${next}`);
		setView(next);
	}

	const invItems = Object.entries(state.ings).sort((a, b) =>
		a[1].name.localeCompare(b[1].name),
	);
	const short = invItems.filter(([id]) => (rows[id]?.net || 0) > 0).length;
	const out = invItems.filter(([, item]) => !(+item.onHand! > 0)).length;
	const totB = flavorList(state.flavors).reduce(
		(sum, [id, flavor]) => sum + (flavor.active === false ? 0 : bottles(state.plan, id)),
		0,
	);
	const cost = Object.values(rows).reduce((sum, row) => sum + row.cost, 0);
	const use = Object.values(rows).reduce((sum, row) => sum + row.useCost, 0);
	const ingUse = Object.entries(rows)
		.filter(([, row]) => !row.pack)
		.reduce((sum, [, row]) => sum + row.useCost, 0);
	const avgIng = totB ? ingUse / totB : 0;
	const build: Array<[string, number, string, string?]> = [
		[
			`Ingredients${totB ? " (plan average)" : ""}`,
			avgIng,
			`Recipe, +${cfg.overage}% overage`,
		],
		...packs(state.ings).map(
			([id, pack]) =>
				[
					pack.name,
					(+(pack.per || 1)) * priceOf(state.ings, id) * overageOf(state.ings, cfg, id),
					`${sname(pack.sup)}${overageOf(state.ings, cfg, id) > 1 ? `, +${cfg.packOver}% spare` : ""}`,
					id,
				] as [string, number, string, string],
		),
	];
	const fullBottle =
		(totB ? avgIng : 0) + packCost(state.ings, cfg);
	const noPrice = Object.entries(rows)
		.filter(([, row]) => row.net > 0 && !row.price)
		.map(([id]) => iname(id));
	const kpis: Array<[string, string, string, string]> = [
		[
			"Lump sum to order",
			money0(cost),
			`${f0(totB)} units, after stock and open POs`,
			"y",
		],
		["Cost per unit, all in", money(fullBottle), "Materials and packaging", ""],
		["Run cost", money0(use), "Everything this run uses", ""],
		[
			"Items to buy",
			f0(Object.values(rows).filter((row) => row.net > 0).length),
			"Lines with a shortfall",
			"g",
		],
		["Units planned", f0(totB), "Across all products", ""],
	];

	return (
		<div className="ops" style={{ ["--y" as string]: cfg.accent }}>
			<div className="app">
				<aside>
					<div className="ws">
						<div className="lg">{(cfg.brand || "S")[0].toUpperCase()}</div>
						<div>
							<b>{cfg.brand}</b>
							<small>Operations planner</small>
						</div>
					</div>
					<nav className="navgrp">
						<Link className="ni" href="/home">
							Portal
						</Link>
						{nav
							.filter((item) => item.on)
							.map((item) => (
								<a
									key={item.v}
									className={`ni ${activeView === item.v ? "on" : ""}`}
									href={`#${item.v}`}
									onClick={() => setView(item.v)}>
									{item.label || MODS[item.v]}
									{item.v === "orders" ? (
										<span className={`ct ${needSign ? "hot" : ""}`}>
											{needSign ||
												pos.filter(
													([, po]) =>
														!["received", "cancelled"].includes(po.status),
												).length ||
												""}
										</span>
									) : null}
									{item.v === "map" ? (
										<span className="ct">{moving || ""}</span>
									) : null}
								</a>
							))}
					</nav>
					<div className="navgrp">
						<h6>Status</h6>
						<div className="ni stat">
							<span className={`dot ${syncDot}`} />
							Saved data
							<span className="ct">{syncLabel}</span>
						</div>
						<div className="ni stat">
							<span
								className={`dot ${state.sync.shopConnected ? "g" : "r"}`}
							/>
							Shopify
							<span className="ct">
								{state.sync.shopConnected
									? state.sync.shopDomain || "Connected"
									: "Not connected"}
							</span>
						</div>
						<div className="ni stat">
							<span
								className={`dot ${state.sync.gmailConnected ? "g" : "r"}`}
							/>
							Gmail
							<span className="ct">
								{state.sync.gmailConnected
									? state.sync.gmailMailbox || "Connected"
									: "Not connected"}
							</span>
						</div>
					</div>
					<div className="me" ref={userMenuRef}>
						<button
							type="button"
							className="mebtn"
							aria-haspopup="menu"
							aria-expanded={userMenuOpen}
							onClick={() => setUserMenuOpen((open) => !open)}>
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
					<div className="sheet" id="app">
						{!state.sync.shopConnected ? (
							<div className="banner">
								Connect a Shopify store to load inventory, sales, and
								unfulfilled orders for this workspace.
								<a
									className="btn p"
									href={shopInstallHref(state.sync.shopDomain)}>
									Connect Shopify
								</a>
							</div>
						) : null}
						{activeView === "inv" ? (
							<>
								<div className="ph">
									<div>
										<h1>{navLabel(cfg, "inv")}</h1>
										<div className="sub">
											Stock on hand, on order and needed by the production plan.
										</div>
									</div>
									<div className="r">
										{state.sync.shopConnected ? (
											<button
												onClick={async () => {
													try {
														showToast("Importing from Shopify…");
														const result = await api<{
															state: OpsState;
															imported: number;
														}>("/api/operations/import", { method: "POST" });
														applyState(result.state);
														showToast(`Imported ${result.imported} variants`);
													} catch (error) {
														showToast(
															error instanceof Error
																? error.message
																: String(error),
														);
													}
												}}>
												Refresh from Shopify
											</button>
										) : (
											<a
												className="btn p"
												href={shopInstallHref(state.sync.shopDomain)}>
												Connect Shopify
											</a>
										)}
									</div>
								</div>
								<div className="sec kpis">
									{[
										["Items tracked", invItems.length],
										["Out of stock", out],
										["Short for plan", short],
									].map(([label, value]) => (
										<div className="card kpi" key={String(label)}>
											<span>{label}</span>
											<b>{value}</b>
											<i />
											<div className="bar" />
										</div>
									))}
								</div>
								<div className="card" style={{ padding: "4px 8px" }}>
									<div className="scroll">
										<table>
											<thead>
												<tr>
													<th>Item</th>
													<th>Vendor</th>
													<th className="num">On hand</th>
													<th className="num">On order</th>
													<th className="num">Needed</th>
													<th className="num">To order</th>
												</tr>
											</thead>
											<tbody>
												{invItems.length ? (
													invItems.map(([id, item]) => {
														const linked =
															state.sync.shopConnected &&
															isShopifyItem(id, item);
														return (
															<tr
																key={id}
																className={linked ? "click" : undefined}
																onClick={
																	linked
																		? () =>
																				openShopify(shopifyItemHref(id))
																		: undefined
																}>
																<td>
																	{linked ? (
																		<a
																			href={shopifyItemHref(id)}
																			target="_blank"
																			rel="noreferrer"
																			onClick={(event) =>
																				event.stopPropagation()
																			}>
																			{item.name}
																		</a>
																	) : (
																		item.name
																	)}
																</td>
																<td>{sname(item.sup)}</td>
																<td className="num">
																	{fq(item.onHand || 0)}
																</td>
																<td className="num">
																	{fq(openPoQty(state.pos, id))}
																</td>
																<td className="num">
																	{fq(rows[id]?.gross || 0)}
																</td>
																<td className="num">
																	<b>{fq(rows[id]?.net || 0)}</b>
																</td>
															</tr>
														);
													})
												) : (
													<tr>
														<td colSpan={6} className="mut">
															No items yet. Connect Shopify or add materials
															in Settings.
														</td>
													</tr>
												)}
											</tbody>
										</table>
									</div>
								</div>
							</>
						) : null}

						{activeView === "calc" ? (
							<>
								<div className="ph">
									<div>
										<h1>{navLabel(cfg, "calc")}</h1>
										<div className="sub">
											Enter units per product. Materials, packaging and purchase
											orders update from it.
										</div>
									</div>
									<div className="r">
										{state.sync.shopConnected ? (
											<button
												onClick={async () => {
													try {
														showToast("Reading 30 days of sales…");
														applyState(
															await api<OpsState>("/api/operations/sales", {
																method: "POST",
															}),
														);
														showToast("Plan set to the last 30 days of sales");
													} catch (error) {
														showToast(
															error instanceof Error
																? error.message
																: String(error),
														);
													}
												}}>
												Fill from Shopify sales
											</button>
										) : (
											<a
												className="btn"
												href={shopInstallHref(state.sync.shopDomain)}>
												Connect Shopify
											</a>
										)}
										<button
											onClick={() =>
												ask(
													"Clear the production plan?",
													<p>All unit counts go back to zero.</p>,
													() => savePlanBottles({}),
												)
											}>
											Clear plan
										</button>
										<button
											className="pri"
											disabled={!supplierSpend.length}
											onClick={() => {
												const none = groups._none;
												ask(
													"Create purchase orders",
													<>
														<p>
															One purchase order per vendor. Each waits for both
															sign-offs before it can be emailed.
														</p>
														<ul>
															{Object.entries(groups)
																.filter(([key]) => key !== "_none")
																.map(([key, lines]) => (
																	<li key={key}>
																		<b>{sname(key)}</b>:{" "}
																		{lines
																			.map(
																				(line) =>
																					`${iname(line.ing)} ${qtyU(line.lbs, line.unit)}`,
																			)
																			.join(", ")}
																		, about{" "}
																		{money0(
																			lines.reduce(
																				(sum, line) =>
																					sum + line.lbs * line.price,
																				0,
																			),
																		)}
																	</li>
																))}
														</ul>
														{none ? (
															<div className="banner">
																{none.length} item(s) have no vendor and are
																left out:{" "}
																{none.map((line) => iname(line.ing)).join(", ")}
															</div>
														) : null}
													</>,
													async () => {
														applyState(
															await api<OpsState>("/api/operations/pos", {
																method: "PUT",
																body: JSON.stringify({ action: "create" }),
															}),
														);
														setPoId(null);
														go("orders");
														showToast(
															"POs created, waiting for both sign-offs",
														);
													},
													"Create purchase orders",
												);
											}}>
											Create purchase orders
										</button>
									</div>
								</div>
								{noPrice.length ? (
									<div className="banner info">
										<span>
											{noPrice.length} item{noPrice.length > 1 ? "s have" : " has"}{" "}
											no price yet, so totals are low by{" "}
											{noPrice.length > 1 ? "their" : "its"} cost:{" "}
											{noPrice.join(", ")}.{" "}
											<a href="#setup">
												Add {noPrice.length > 1 ? "prices" : "a price"}
											</a>
										</span>
									</div>
								) : null}
								<div className="sec kpis">
									{kpis
										.filter((item) => !cfg.hide?.[item[0]])
										.map((item) => (
											<div className="card kpi" key={item[0]}>
												<span>{item[0]}</span>
												<b>{item[1]}</b>
												<i>{item[2]}</i>
												<div className={`bar ${item[3]}`} />
											</div>
										))}
								</div>
								<div className="sec two">
									<div>
										<h2 className="h2">
											Production plan{" "}
											<span className="note">
												units per product
												{cfg.bpp
													? ""
													: "; set bottles per pallet in Recipes & settings to plan in pallets"}
											</span>
										</h2>
										<div className="card" style={{ padding: "4px 8px" }}>
											<table className="plan">
												<thead>
													<tr>
														<th>Product</th>
														{cfg.bpp ? <th className="num">Pallets</th> : null}
														<th className="num">Units</th>
														<th className="num">Materials / unit</th>
														<th className="num">All in / unit</th>
													</tr>
												</thead>
												<tbody>
													{flavorList(state.flavors)
														.filter(([, flavor]) => flavor.active !== false)
														.map(([id, flavor]) => (
															<tr key={id}>
																<td>
																	<b>{flavor.name}</b>
																	<div className="sm mut">
																		{flavor.sku || "No SKU yet"}
																	</div>
																</td>
																{cfg.bpp ? (
																	<td className="num">
																		<input
																			type="number"
																			min={0}
																			step={0.25}
																			value={
																				bottles(state.plan, id)
																					? +(
																							bottles(state.plan, id) / cfg.bpp
																						).toFixed(2)
																					: ""
																			}
																			onChange={(event) =>
																				savePlanBottles({
																					...state.plan.bottles,
																					[id]: Math.round(
																						(+event.target.value || 0) *
																							(+cfg.bpp || 0),
																					),
																				})
																			}
																		/>
																	</td>
																) : null}
																<td className="num">
																	<input
																		type="number"
																		min={0}
																		step={1}
																		value={bottles(state.plan, id) || ""}
																		placeholder="0"
																		onChange={(event) =>
																			savePlanBottles({
																				...state.plan.bottles,
																				[id]: Math.max(
																					0,
																					Math.round(+event.target.value || 0),
																				),
																			})
																		}
																	/>
																</td>
																<td className="num">
																	{money(flavorCost(flavor, state.ings, cfg))}
																</td>
																<td className="num">
																	<b>
																		{money(fullCost(flavor, state.ings, cfg))}
																	</b>
																</td>
															</tr>
														))}
												</tbody>
											</table>
										</div>
									</div>
									<div>
										<h2 className="h2">
											Cost of one unit{" "}
											<span className="note">
												{totB
													? "plan average"
													: "add bottles to see the plan average"}
											</span>
										</h2>
										<div className="card" style={{ padding: "4px 8px" }}>
											<table className="build">
												<tbody>
													{build.map(([name, value, src, id]) => (
														<tr key={name}>
															<td>
																{name}
																<div className="src">{src}</div>
															</td>
															<td className="num">
																{id && !priceOf(state.ings, id) ? (
																	<span className="pill warn">No price</span>
																) : value > 0 && value < 0.01 ? (
																	`$${value.toFixed(4)}`
																) : (
																	money(value)
																)}
															</td>
															<td className="num mut sm">
																{fullBottle
																	? `${f0((value / fullBottle) * 100)}%`
																	: ""}
															</td>
														</tr>
													))}
													<tr className="tot">
														<td>Per unit</td>
														<td className="num">{money(fullBottle)}</td>
														<td />
													</tr>
												</tbody>
											</table>
										</div>
										<h2 className="h2" style={{ marginTop: 18 }}>
											To order by vendor
										</h2>
										<div className="card">
											<div className="bars">
												{supplierSpend.length ? (
													supplierSpend.map(([key, value]) => (
														<div className="bar2" key={key}>
															<span>
																{key === "_none" ? "No vendor set" : sname(key)}
															</span>
															<span>
																<i
																	style={{
																		width: `${Math.max(2, (value / (supplierSpend[0]?.[1] || 1)) * 100)}%`,
																	}}
																/>
															</span>
															<span className="num">
																{value ? (
																	money0(value)
																) : (
																	<span className="pill warn">No price</span>
																)}
															</span>
														</div>
													))
												) : (
													<span className="mut">Nothing to order yet.</span>
												)}
											</div>
										</div>
									</div>
								</div>
								<div className="sec">
									<h2 className="h2">Ingredients and packaging</h2>
									{Object.keys(rows).length ? (
										<div className="chips" role="tablist">
											{[
												["all", "All products"] as const,
												...flavorList(state.flavors)
													.filter(
														([id, flavor]) =>
															flavor.active !== false &&
															bottles(state.plan, id),
													)
													.map(
														([id, flavor]) => [id, flavor.name] as const,
													),
											].map(([id, name]) => (
												<button
													key={id}
													role="tab"
													className={flav === id ? "on" : ""}
													onClick={() => setFlav(id)}>
													{name}
												</button>
											))}
										</div>
									) : null}
									{!Object.keys(rows).length ? (
										<div className="empty">
											<div>
												Ingredients and packaging for the run appear here.
												Enter units for at least one product above.
											</div>
										</div>
									) : flav === "all" ? (
										<>
											<CalcTable
												list={Object.entries(rows)
													.filter(([, row]) => !row.pack)
													.sort(
														(a, b) =>
															sname(a[1].sup).localeCompare(sname(b[1].sup)) ||
															b[1].gross - a[1].gross,
													)}
												pack={false}
												cfgOver={cfg.overage}
												cfgPack={cfg.packOver}
												sname={sname}
												iname={iname}
												money={money}
												currency={currency}
												onHand={(id, value) =>
													saveIng(id, {
														...state.ings[id],
														onHand: value,
													})
												}
											/>
											<div style={{ marginTop: 12 }}>
												<CalcTable
													list={Object.entries(rows)
														.filter(([, row]) => row.pack)
														.sort(
															(a, b) =>
																(state.ings[a[0]]?.ord || 9) -
																(state.ings[b[0]]?.ord || 9),
														)}
													pack
													cfgOver={cfg.overage}
													cfgPack={cfg.packOver}
													sname={sname}
													iname={iname}
													money={money}
													currency={currency}
													onHand={(id, value) =>
														saveIng(id, {
															...state.ings[id],
															onHand: value,
														})
													}
												/>
											</div>
										</>
									) : (
										<FlavorDetail
											flavor={state.flavors[flav]}
											units={bottles(state.plan, flav)}
											ings={state.ings}
											cfg={cfg}
											iname={iname}
											sname={sname}
											money={money}
										/>
									)}
								</div>
							</>
						) : null}

						{activeView === "orders" ? (
							selectedPo && selectedPoId ? (
								<OrdersView
									state={state}
									pos={pos}
									po={selectedPo}
									poId={selectedPoId}
									mine={mine}
									currency={currency}
									iname={iname}
									thread={threads[selectedPoId]}
									reply={reply}
									setReply={setReply}
									onSelect={setPoId}
									onToast={showToast}
									onAsk={ask}
									onState={applyState}
									onThread={(id, thread) =>
										setThreads((current) => ({ ...current, [id]: thread }))
									}
								/>
							) : (
								<>
									<div className="ph">
										<div>
											<h1>Purchase orders</h1>
											<div className="sub">
												One PO per vendor, emailed from Gmail after both
												approvers sign off.
											</div>
										</div>
									</div>
									<div className="empty">
										<div>
											Purchase orders appear here. Enter a production plan,
											then press Create purchase orders.
										</div>
										<div className="btns" style={{ justifyContent: "center" }}>
											<a className="btn p" href="#calc">
												Open batch calculator
											</a>
										</div>
									</div>
								</>
							)
						) : null}

						{activeView === "spend" ? (
							<SpendView
								state={state}
								led={led}
								setLed={setLed}
								currency={currency}
								sname={sname}
								cost={cost}
								ledgerDraft={ledgerDraft}
								setLedgerDraft={setLedgerDraft}
								onToast={showToast}
								onState={applyState}
							/>
						) : null}

						{activeView === "map" ? (
							<>
								<div className="ph">
									<div>
										<h1>{navLabel(cfg, "map")}</h1>
										<div className="sub">
											Where ingredients and packaging ship from. Routes end at
											your ship-to location (set coordinates in Settings).
										</div>
									</div>
								</div>
								<div className="sec">
									<h2 className="h2">
										Customer orders to ship{" "}
										{state.sync.shopConnected ? (
											<button
												className="sm"
												onClick={async () => {
													try {
														setOutbound(
															await api<{
																list: OutboundOrder[];
																more: boolean;
															}>("/api/operations/outbound"),
														);
													} catch (error) {
														showToast(
															error instanceof Error
																? error.message
																: String(error),
														);
													}
												}}>
												Load from Shopify
											</button>
										) : (
											<a
												className="btn sm"
												href={shopInstallHref(state.sync.shopDomain)}>
												Connect Shopify
											</a>
										)}
									</h2>
									<div className="card" style={{ padding: "4px 8px" }}>
										<table>
											<thead>
												<tr>
													<th>Order</th>
													<th>Placed</th>
													<th>Status</th>
												</tr>
											</thead>
											<tbody>
												{outbound ? (
													outbound.list.length ? (
														outbound.list.map((order) => (
															<tr key={order.name}>
																<td>{order.name}</td>
																<td>
																	{new Date(
																		order.createdAt,
																	).toLocaleDateString()}
																</td>
																<td>{order.displayFulfillmentStatus}</td>
															</tr>
														))
													) : (
														<tr>
															<td colSpan={3} className="mut">
																Nothing waiting to ship.
															</td>
														</tr>
													)
												) : (
													<tr>
														<td colSpan={3} className="mut">
															Not loaded yet.
														</td>
													</tr>
												)}
											</tbody>
										</table>
										{outbound?.more ? (
											<p className="sm mut">List is partial.</p>
										) : null}
									</div>
								</div>
								<h2 className="h2">Inbound from vendors</h2>
								<div className="mapbox">
									<div className="mapctl">
										<button className="on">Nationwide</button>
									</div>
									<OperationsMap
										sups={state.sups}
										pos={state.pos}
										cfg={cfg}
									/>
								</div>
								<div className="legend">
									<span>
										<b style={{ background: "#a3a39e" }} />
										Vendor, no open PO
									</span>
									<span>
										<b style={{ background: "#2563eb" }} />
										PO sent or confirmed
									</span>
									<span>
										<b
											style={{
												background: "#f5cf00",
												border: "1px solid #111",
											}}
										/>
										In transit (dot is the estimated position)
									</span>
									<span>
										<b style={{ background: "#16a34a" }} />
										Received
									</span>
								</div>
								<div className="card" style={{ padding: "4px 8px" }}>
									<table>
										<thead>
											<tr>
												<th>PO</th>
												<th>Vendor</th>
												<th>Ships from</th>
												<th>Status</th>
												<th>Carrier / tracking</th>
												<th>ETA</th>
											</tr>
										</thead>
										<tbody>
											{pos.filter(([, po]) => po.status !== "cancelled")
												.length ? (
												pos
													.filter(([, po]) => po.status !== "cancelled")
													.map(([id, po]) => {
														const ship = po.ship || {};
														const url = trackUrl(
															ship.carrier || "",
															ship.track || "",
														);
														return (
															<tr
																key={id}
																className={
																	state.sync.shopConnected ? "click" : undefined
																}
																onClick={
																	state.sync.shopConnected
																		? () => openShopify(shopifyPoHref(id))
																		: undefined
																}>
																<td>
																	<a
																		href="#orders"
																		onClick={(event) => {
																			event.stopPropagation();
																			setPoId(id);
																			go("orders");
																		}}>
																		{po.num}
																	</a>
																</td>
																<td>{po.supName}</td>
																<td>{state.sups[po.sup]?.city || ""}</td>
																<td>
																	<Pill status={po.status} />
																</td>
																<td>
																	{url ? (
																		<a href={url}>
																			{ship.carrier} {ship.track} ↗
																		</a>
																	) : (
																		[ship.carrier, ship.track]
																			.filter(Boolean)
																			.join(" ")
																	)}
																</td>
																<td>{ship.eta || ""}</td>
															</tr>
														);
													})
											) : (
												<tr>
													<td colSpan={6} className="mut">
														No purchase orders yet. Vendors are shown on the
														map.
													</td>
												</tr>
											)}
										</tbody>
									</table>
								</div>
							</>
						) : null}

						{activeView === "setup" ? (
							<SetupView
								state={state}
								editF={editF}
								draftF={draftF}
								setEditF={setEditF}
								setDraftF={setDraftF}
								newIng={newIng}
								setNewIng={setNewIng}
								newIngSup={newIngSup}
								setNewIngSup={setNewIngSup}
								newSup={newSup}
								setNewSup={setNewSup}
								onAsk={ask}
								onToast={showToast}
								onState={applyState}
								saveCfg={saveCfg}
							/>
						) : null}
					</div>
				</main>
			</div>
			{modal ? (
				<>
					<div className="scrim" onClick={() => setModal(null)} />
					<div className="drawer" role="dialog" aria-label={modal.title}>
						<div className="hd">
							<h2>{modal.title}</h2>
							<button className="btn sm" onClick={() => setModal(null)}>
								Close
							</button>
						</div>
						<div className="bd">{modal.body}</div>
						<div className="ft">
							<button className="btn" onClick={() => setModal(null)}>
								Cancel
							</button>
							<button
								className="btn p"
								onClick={async () => {
									const run = modal.ok;
									setModal(null);
									await run();
								}}>
								{modal.label || "Confirm"}
							</button>
						</div>
					</div>
				</>
			) : null}
			{toast ? <div className="toast">{toast}</div> : null}
		</div>
	);
}

function CalcTable({
	list,
	pack,
	cfgOver,
	cfgPack,
	sname,
	iname,
	money,
	currency,
	onHand,
}: {
	list: Array<[string, ReturnType<typeof calc>[string]]>;
	pack: boolean;
	cfgOver: number;
	cfgPack: number;
	sname: (id: string) => string;
	iname: (id: string) => string;
	money: (n: number) => string;
	currency: string;
	onHand: (id: string, value: number) => void;
}) {
	return (
		<div className="card" style={{ padding: "4px 8px" }}>
			<table>
				<thead>
					<tr>
						<th>{pack ? "Item" : "Ingredient"}</th>
						<th>Vendor</th>
						<th className="num">
							Need +{pack ? cfgPack : cfgOver}%
						</th>
						<th className="num">On hand</th>
						<th className="num">To order</th>
						<th className="num">Price</th>
						<th className="num">Cost</th>
					</tr>
				</thead>
				<tbody>
					{list.map(([id, row]) => (
						<tr key={id}>
							<td>
								{iname(id)}
								{row.noPO ? (
									<span className="pill vio"> Billed by co-packer</span>
								) : null}
							</td>
							<td>
								{row.sup ? (
									sname(row.sup)
								) : (
									<span className="pill warn">No vendor</span>
								)}
							</td>
							<td className="num">{qtyU(row.gross, row.unit)}</td>
							<td className="num">
								{row.noPO ? null : (
									<input
										type="number"
										min={0}
										step="any"
										value={row.onHand || ""}
										placeholder="0"
										style={{ maxWidth: 100, textAlign: "right" }}
										onChange={(event) =>
											onHand(id, Math.max(0, +event.target.value || 0))
										}
									/>
								)}
							</td>
							<td className="num">
								<b>{qtyU(row.net, row.unit)}</b>
							</td>
							<td className="num">
								{row.price ? (
									perU(row.price, row.unit, currency)
								) : (
									<span className="pill warn">No price</span>
								)}
							</td>
							<td className="num">
								<b>{money(row.cost)}</b>
							</td>
						</tr>
					))}
				</tbody>
				<tfoot>
					<tr>
						<td colSpan={6}>{pack ? "Packaging and tolling" : "Ingredients"}</td>
						<td className="num">
							{money(list.reduce((sum, [, row]) => sum + row.cost, 0))}
						</td>
					</tr>
				</tfoot>
			</table>
		</div>
	);
}

function FlavorDetail({
	flavor,
	units,
	ings,
	cfg,
	iname,
	sname,
	money,
}: {
	flavor: OpsFlavor;
	units: number;
	ings: Record<string, OpsIngredient>;
	cfg: OpsState["cfg"];
	iname: (id: string) => string;
	sname: (id: string) => string;
	money: (n: number) => string;
}) {
	const over = 1 + (+cfg.overage || 0) / 100;
	return (
		<>
			<p className="mut" style={{ margin: "0 0 10px" }}>
				{flavor.name} · {f0(units)} units
				{cfg.bpp ? ` (${f2(units / cfg.bpp)} pallets)` : ""} ·{" "}
				{money(fullCost(flavor, ings, cfg))} per unit all in,{" "}
				{money(fullCost(flavor, ings, cfg) * units)} for the run
			</p>
			<div className="card" style={{ padding: "4px 8px" }}>
				<table>
					<thead>
						<tr>
							<th>Item</th>
							<th className="num">Per unit</th>
							<th className="num">Batch</th>
							<th className="num">With overage</th>
							<th className="num">Cost</th>
							<th>Vendor</th>
						</tr>
					</thead>
					<tbody>
						{(flavor.recipe || []).map((line) => {
							const batch = units * line.q;
							const gross = batch * over;
							return (
								<tr key={line.ing}>
									<td>{iname(line.ing)}</td>
									<td className="num">
										{line.q} {ings[line.ing]?.unit || "ea"}
									</td>
									<td className="num">{fq(batch)}</td>
									<td className="num">
										<b>{fq(gross)}</b>
									</td>
									<td className="num">
										{money(gross * priceOf(ings, line.ing))}
									</td>
									<td>{sname(ings[line.ing]?.sup || "")}</td>
								</tr>
							);
						})}
						{packs(ings).map(([id, pack]) => {
							const gross = Math.ceil(
								units * (+(pack.per || 1)) * overageOf(ings, cfg, id),
							);
							return (
								<tr key={id}>
									<td>{pack.name}</td>
									<td className="num">{pack.per || 1} ea</td>
									<td className="num">{f0(units * (+(pack.per || 1)))} ea</td>
									<td className="num">
										<b>{f0(gross)} ea</b>
									</td>
									<td className="num">{money(gross * priceOf(ings, id))}</td>
									<td>{sname(pack.sup)}</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</>
	);
}

function OrdersView({
	state,
	pos,
	po,
	poId,
	mine,
	currency,
	iname,
	thread,
	reply,
	setReply,
	onSelect,
	onToast,
	onAsk,
	onState,
	onThread,
}: {
	state: OpsState;
	pos: Array<[string, OpsPo]>;
	po: OpsPo;
	poId: string;
	mine: string | null;
	currency: string;
	iname: (id: string) => string;
	thread?: ThreadState;
	reply: string;
	setReply: (value: string) => void;
	onSelect: (id: string) => void;
	onToast: (text: string) => void;
	onAsk: (
		title: string,
		body: ReactNode,
		ok: () => void | Promise<void>,
		label?: string,
	) => void;
	onState: (state: OpsState) => void;
	onThread: (id: string, thread: ThreadState) => void;
}) {
	const money = (n: number) => usd(n, currency);
	const money0 = (n: number) => usd0(n, currency);
	const signed = allSigned(po, state.cfg);
	const approvals = approvalsOf(po, state.cfg);
	const step = PO_STEPS.indexOf(po.status as (typeof PO_STEPS)[number]);
	const ship = po.ship || {};
	const tracking = trackUrl(ship.carrier || "", ship.track || "");
	const need = pos.filter(([, row]) => row.status === "draft").length;
	const body = mailBody({
		po,
		cfg: state.cfg,
		supplier: state.sups[po.sup],
		ings: state.ings,
	});
	const subject = mailSubject(po, state.cfg.brand);

	async function mutate(payload: Record<string, unknown>) {
		onState(
			await api<OpsState>("/api/operations/pos", {
				method: "PUT",
				body: JSON.stringify({ id: poId, ...payload }),
			}),
		);
	}

	return (
		<>
			<div className="ph">
				<div>
					<h1>Purchase orders</h1>
					<div className="sub">
						One PO per vendor, emailed from Gmail after both approvers sign off.
					</div>
				</div>
				<div className="r">
					<button
						onClick={async () => {
							try {
								const result = await api<{
									state: OpsState;
									threads: Record<string, ThreadState>;
								}>("/api/operations/mail", {
									method: "POST",
									body: JSON.stringify({ action: "syncall" }),
								});
								onState(result.state);
								for (const [id, item] of Object.entries(result.threads || {})) {
									onThread(id, item);
								}
								onToast("Inbox checked");
							} catch (error) {
								onToast(
									error instanceof Error ? error.message : String(error),
								);
							}
						}}>
						Check Gmail for replies
					</button>
				</div>
			</div>
			{need ? (
				<div className="banner info">
					<span>
						{need} PO{need > 1 ? "s" : ""} waiting for sign-off.
					</span>
				</div>
			) : null}
			<div className="pog">
				<aside className="po-list">
					{pos.map(([id, row]) => (
						<button
							key={id}
							className={`po-item ${id === poId ? "on" : ""}`}
							onClick={() => {
								onSelect(id);
								if (state.sync.shopConnected) {
									openShopify(shopifyPoHref(id));
								}
							}}>
							<span
								style={{
									display: "flex",
									justifyContent: "space-between",
									gap: 8,
								}}>
								<b>{row.num}</b>
								<Pill status={row.status} />
							</span>
							<span>{row.supName}</span>
							<span className="sm mut">
								{row.date} · {row.lines.length} item
								{row.lines.length > 1 ? "s" : ""} · {money0(poTotal(row))}
								{(row.replies || 0) > 1 ? ` · ${row.replies} emails` : ""}
							</span>
						</button>
					))}
				</aside>
				<section className="card">
					<div
						style={{
							display: "flex",
							flexWrap: "wrap",
							justifyContent: "space-between",
							gap: 10,
						}}>
						<div>
							<h2 style={{ fontSize: 17 }}>
								{state.sync.shopConnected ? (
									<a
										href={shopifyPoHref(poId)}
										target="_blank"
										rel="noreferrer">
										{po.num}
									</a>
								) : (
									po.num
								)}
							</h2>
							<div className="mut">
								{po.supName} · {state.sups[po.sup]?.city || ""}
							</div>
						</div>
						<div style={{ textAlign: "right" }}>
							<Pill status={po.status} />
							<div
								style={{
									fontSize: 20,
									fontWeight: 600,
									marginTop: 4,
									fontVariantNumeric: "tabular-nums",
								}}>
								{money(poTotal(po))}
							</div>
						</div>
					</div>
					<div className="chev">
						{PO_STEPS.map((key, index) => (
							<div
								key={key}
								className={`cv ${po.status === "cancelled" ? "error" : index < step ? "ok" : index === step ? "run" : ""}`}>
								{index < step ? "✓ " : ""}
								{PO_LABELS[key]}
							</div>
						))}
					</div>
					<table>
						<thead>
							<tr>
								<th>Item</th>
								<th className="num">Quantity</th>
								<th className="num">Price</th>
								<th className="num">Amount</th>
							</tr>
						</thead>
						<tbody>
							{po.lines.map((line) => {
								const linked =
									state.sync.shopConnected &&
									isShopifyItem(line.ing, state.ings[line.ing]);
								return (
								<tr
									key={line.ing}
									className={linked ? "click" : undefined}
									onClick={
										linked
											? () => openShopify(shopifyItemHref(line.ing))
											: undefined
									}>
									<td>
										{linked ? (
											<a
												href={shopifyItemHref(line.ing)}
												target="_blank"
												rel="noreferrer"
												onClick={(event) => event.stopPropagation()}>
												{iname(line.ing)}
											</a>
										) : (
											iname(line.ing)
										)}
										{line.split ? (
											<div className="sm mut">{line.split}</div>
										) : null}
									</td>
									<td className="num">{qtyU(line.lbs, line.unit || "ea")}</td>
									<td className="num">
										{line.price
											? perU(line.price, line.unit || "ea", currency)
											: "—"}
									</td>
									<td className="num">{money(line.lbs * (+line.price || 0))}</td>
								</tr>
								);
							})}
						</tbody>
						<tfoot>
							<tr>
								<td colSpan={3}>
									<b>Estimated total</b>
								</td>
								<td className="num">
									<b>{money(poTotal(po))}</b>
								</td>
							</tr>
						</tfoot>
					</table>
					<h3 className="ct3" style={{ marginTop: 20 }}>
						Sign-off
					</h3>
					<p className="sm mut" style={{ margin: "4px 0 0" }}>
						Both approvals are needed before this PO can be emailed. Each person
						approves from their own sign-in.
					</p>
					<div className="sign">
						{approvals.map((approver) => (
							<div key={approver.key} className={approver.ok ? "yes" : ""}>
								<b>{approver.name}</b>
								<div className="sm mut">{approver.email}</div>
								{approver.ok ? (
									<div style={{ marginTop: 6 }}>
										<span className="pill ok">Approved</span>{" "}
										<span className="sm mut">
											{new Date(approver.ok.at).toLocaleString([], {
												month: "short",
												day: "numeric",
												hour: "numeric",
												minute: "2-digit",
											})}
										</span>
										{mine === approver.key && po.status === "approved" ? (
											<button
												className="sm"
												style={{ marginTop: 8 }}
												onClick={() => mutate({ action: "unsign" })}>
												Withdraw my approval
											</button>
										) : null}
									</div>
								) : mine === approver.key && po.status === "draft" ? (
									<button
										style={{ marginTop: 8 }}
										onClick={() =>
											onAsk(
												`Approve ${po.num}?`,
												<p>
													You are approving {po.supName} for about{" "}
													<b>{money(poTotal(po))}</b> as {approver.name}.
												</p>,
												() => mutate({ action: "sign" }),
											)
										}>
										Approve as {approver.name}
									</button>
								) : (
									<div className="sm mut" style={{ marginTop: 6 }}>
										Waiting for {approver.name} to sign in and approve
									</div>
								)}
							</div>
						))}
					</div>
					<h3 className="ct3" style={{ marginTop: 22 }}>
						Email to vendor
					</h3>
					<div className="fields" style={{ marginTop: 8 }}>
						<label className="lbl">
							To
							<input
								defaultValue={(po.to || []).join(", ")}
								placeholder="vendor@email.com"
								onBlur={(event) =>
									mutate({
										action: "edit",
										field: "to",
										value: parseEmails(event.target.value),
									})
								}
							/>
						</label>
						<label className="lbl">
							Cc
							<input
								defaultValue={(po.cc || []).join(", ")}
								onBlur={(event) =>
									mutate({
										action: "edit",
										field: "cc",
										value: parseEmails(event.target.value),
									})
								}
							/>
						</label>
					</div>
					<label className="lbl" style={{ marginTop: 10 }}>
						Note for vendor
						<input
							defaultValue={po.note || ""}
							placeholder="Optional, e.g. need-by date, liftgate needed, deliveries 10am–3pm"
							onBlur={(event) =>
								mutate({
									action: "edit",
									field: "note",
									value: event.target.value,
								})
							}
						/>
					</label>
					<div className="mail" style={{ marginTop: 10 }}>
						<b>{subject}</b>
						{"\n\n"}
						{body}
					</div>
					<div className="btns">
						{po.status === "approved" ? (
							<>
								<button
									className="pri"
									onClick={() =>
										onAsk(
											`Send ${po.num}?`,
											<p>
												This emails the PO from the workspace Gmail mailbox to{" "}
												<b>{po.to.join(", ")}</b>
												{po.cc?.length ? ` (cc ${po.cc.join(", ")})` : ""}.
											</p>,
											async () => {
												const result = await api<{ state: OpsState }>(
													"/api/operations/mail",
													{
														method: "POST",
														body: JSON.stringify({
															action: "send",
															id: poId,
														}),
													},
												);
												onState(result.state);
												onToast(`PO emailed to ${po.supName}`);
											},
										)
									}>
									Send via Gmail
								</button>
								<button
									onClick={async () => {
										const result = await api<{ state: OpsState }>(
											"/api/operations/mail",
											{
												method: "POST",
												body: JSON.stringify({
													action: "draft",
													id: poId,
												}),
											},
										);
										onState(result.state);
										onToast("Draft saved in Gmail");
									}}>
									Save as Gmail draft
								</button>
							</>
						) : po.status === "draft" ? (
							<button disabled>Send via Gmail (needs both sign-offs)</button>
						) : null}
						<button
							onClick={async () => {
								try {
									await navigator.clipboard.writeText(`${subject}\n\n${body}`);
									onToast("Email copied");
								} catch {
									onToast("Copy was blocked, select the text instead");
								}
							}}>
							Copy email
						</button>
						{!["cancelled", "received"].includes(po.status) ? (
							<button
								onClick={() =>
									onAsk(
										`Cancel ${po.num}?`,
										<p>The PO stays in the list, marked cancelled.</p>,
										() => mutate({ action: "status", status: "cancelled" }),
									)
								}>
								Cancel PO
							</button>
						) : null}
					</div>
					{po.draftUrl ? (
						<p className="sm">
							<a href={po.draftUrl}>Open draft in Gmail</a>
						</p>
					) : null}
					<h3 className="ct3" style={{ marginTop: 24 }}>
						Vendor response and tracking
					</h3>
					<div className="fields" style={{ marginTop: 8 }}>
						<label className="lbl">
							Confirmed ship date
							<input
								type="date"
								value={ship.shipDate || ""}
								onChange={(event) =>
									mutate({
										action: "ship",
										ship: { shipDate: event.target.value },
									})
								}
							/>
						</label>
						<label className="lbl">
							Expected arrival
							<input
								type="date"
								value={ship.eta || ""}
								onChange={(event) =>
									mutate({
										action: "ship",
										ship: { eta: event.target.value },
									})
								}
							/>
						</label>
						<label className="lbl">
							Carrier
							<select
								value={ship.carrier || ""}
								onChange={(event) =>
									mutate({
										action: "ship",
										ship: { carrier: event.target.value },
									})
								}>
								{CARRIERS.map((carrier) => (
									<option key={carrier} value={carrier}>
										{carrier || "Choose…"}
									</option>
								))}
							</select>
						</label>
						<label className="lbl">
							Tracking or PRO #
							<input
								value={ship.track || ""}
								onChange={(event) =>
									mutate({
										action: "ship",
										ship: { track: event.target.value },
									})
								}
							/>
						</label>
						<label className="lbl">
							Final invoice $
							<input
								type="number"
								step="0.01"
								defaultValue={po.invoice || ""}
								placeholder={f2(poTotal(po))}
								onBlur={(event) =>
									mutate({
										action: "edit",
										field: "invoice",
										value: +event.target.value || "",
									})
								}
							/>
						</label>
					</div>
					{tracking ? (
						<p className="sm">
							<a href={tracking}>
								Track {ship.track} on {ship.carrier} ↗
							</a>
						</p>
					) : null}
					<div className="btns">
						{po.status === "sent" ? (
							<button
								onClick={() =>
									mutate({ action: "status", status: "confirmed" })
								}>
								Mark confirmed
							</button>
						) : null}
						{["sent", "confirmed"].includes(po.status) ? (
							<button
								onClick={() => mutate({ action: "status", status: "shipped" })}>
								Mark shipped
							</button>
						) : null}
						{["confirmed", "shipped"].includes(po.status) ? (
							<button
								className="pri"
								onClick={() =>
									onAsk(
										`Receive ${po.num}?`,
										<>
											<p>Adds these quantities to on-hand stock:</p>
											<ul>
												{po.lines.map((line) => (
													<li key={line.ing}>
														{iname(line.ing)}:{" "}
														{qtyU(line.lbs, line.unit || "ea")}
													</li>
												))}
											</ul>
										</>,
										() => mutate({ action: "receive" }),
									)
								}>
								Mark received
							</button>
						) : null}
					</div>
					<h3 className="ct3" style={{ marginTop: 24 }}>
						Email thread
					</h3>
					{["draft", "approved"].includes(po.status) && !po.threadId ? (
						<p className="mut sm">Replies appear here after the PO is sent.</p>
					) : (
						<div className="btns" style={{ marginTop: 6 }}>
							<button
								onClick={async () => {
									const result = await api<{
										state: OpsState;
										thread: ThreadState;
									}>("/api/operations/mail", {
										method: "POST",
										body: JSON.stringify({ action: "sync", id: poId }),
									});
									onState(result.state);
									onThread(poId, result.thread);
								}}>
								Load replies from Gmail
							</button>
							{po.threadUrl ? (
								<a href={po.threadUrl}>
									<button>Open in Gmail</button>
								</a>
							) : null}
						</div>
					)}
					<div>
						{thread?.err ? (
							<div className="banner" style={{ marginTop: 8 }}>
								{thread.err}
							</div>
						) : thread?.msgs.length ? (
							thread.msgs.map((message) => (
								<div className="msg" key={message.id}>
									<div className="sm">
										<b>{message.from}</b> ·{" "}
										<span className="mut">{message.date}</span>
									</div>
									<pre>{message.body}</pre>
								</div>
							))
						) : thread ? (
							<p className="mut">No messages found yet.</p>
						) : null}
					</div>
					{thread?.msgs.length ? (
						<>
							<label className="lbl" style={{ marginTop: 10 }}>
								Reply to vendor
								<textarea
									rows={4}
									value={reply}
									placeholder="Write your response…"
									onChange={(event) => setReply(event.target.value)}
								/>
							</label>
							<div className="btns">
								<button
									className="pri"
									onClick={() =>
										onAsk(
											"Send reply?",
											<p>Replies to everyone on the {po.num} thread.</p>,
											async () => {
												const result = await api<{
													state: OpsState;
													thread: ThreadState;
												}>("/api/operations/mail", {
													method: "POST",
													body: JSON.stringify({
														action: "reply",
														id: poId,
														text: reply,
													}),
												});
												onState(result.state);
												onThread(poId, result.thread);
												setReply("");
												onToast("Reply sent");
											},
										)
									}>
									Send reply
								</button>
							</div>
						</>
					) : null}
					<details>
						<summary>Activity log</summary>
						{(po.log || [])
							.slice()
							.reverse()
							.map((entry, index) => (
								<div className="sm" key={`${entry.ts}-${index}`}>
									<span className="mut">
										{new Date(entry.ts).toLocaleString()}
									</span>
									, {entry.text}
								</div>
							))}
					</details>
					{signed ? null : null}
				</section>
			</div>
		</>
	);
}

function SpendView({
	state,
	led,
	setLed,
	currency,
	sname,
	cost,
	ledgerDraft,
	setLedgerDraft,
	onToast,
	onState,
}: {
	state: OpsState;
	led: string;
	setLed: (value: string) => void;
	currency: string;
	sname: (id: string) => string;
	cost: number;
	ledgerDraft: {
		date: string;
		sup: string;
		ref: string;
		desc: string;
		amount: string;
	};
	setLedgerDraft: (value: {
		date: string;
		sup: string;
		ref: string;
		desc: string;
		amount: string;
	}) => void;
	onToast: (text: string) => void;
	onState: (state: OpsState) => void;
}) {
	const money = (n: number) => usd(n, currency);
	const money0 = (n: number) => usd0(n, currency);
	const entries = Object.entries(state.ledger)
		.map(([id, row]) => ({ id, ...row }))
		.filter((row) => +row.amount)
		.sort((a, b) => String(b.date).localeCompare(String(a.date)));
	const tot = entries.reduce((sum, row) => sum + (+row.amount || 0), 0);
	const est = entries
		.filter((row) => row.kind === "estimate")
		.reduce((sum, row) => sum + (+row.amount || 0), 0);
	const year = new Date().getFullYear();
	const ytd = entries
		.filter((row) => String(row.date).startsWith(String(year)))
		.reduce((sum, row) => sum + (+row.amount || 0), 0);
	const openPO = Object.values(state.pos)
		.filter((po) => !["received", "cancelled"].includes(po.status))
		.reduce((sum, po) => sum + poTotal(po), 0);
	const byVendor: Record<string, number> = {};
	for (const row of entries) {
		byVendor[row.sup] = (byVendor[row.sup] || 0) + (+row.amount || 0);
	}
	const vendors = Object.entries(byVendor).sort((a, b) => b[1] - a[1]);
	const byQuarter: Record<string, number> = {};
	for (const row of entries) {
		const date = String(row.date);
		const key = `${date.slice(0, 4)} Q${Math.floor((+date.slice(5, 7) - 1) / 3) + 1}`;
		byQuarter[key] = (byQuarter[key] || 0) + (+row.amount || 0);
	}
	const quarters = Object.entries(byQuarter).sort((a, b) =>
		a[0].localeCompare(b[0]),
	);
	const shown = led ? entries.filter((row) => row.sup === led) : entries;
	const first = entries.length ? entries[entries.length - 1].date : "";
	const last = entries.length ? entries[0].date : "";
	const prices = Object.entries(state.ings).sort(
		(a, b) =>
			sname(a[1].sup).localeCompare(sname(b[1].sup)) ||
			a[1].name.localeCompare(b[1].name),
	);

	return (
		<>
			<div className="ph">
				<div>
					<h1>Spend & pricing</h1>
					<div className="sub">
						Invoices you add and POs you receive. {first} {first ? "to" : ""}{" "}
						{last}
					</div>
				</div>
				<div className="r">
					<button
						className="pri"
						onClick={async () => {
							const text = `${state.cfg.brand} spend: ${money(tot)}\n${vendors
								.map(([key, value]) => `- ${sname(key)}: ${money(value)}`)
								.join("\n")}\nCurrent plan to order: ${money(cost)}`;
							try {
								await navigator.clipboard.writeText(text);
								onToast("Summary copied");
							} catch {
								onToast("Copy was blocked");
							}
						}}>
						Copy summary
					</button>
				</div>
			</div>
			<div className="sec kpis">
				<div className="card kpi">
					<span>All spend found</span>
					<b>{money0(tot)}</b>
					<i>{entries.length} invoices</i>
					<div className="bar y" />
				</div>
				<div className="card kpi">
					<span>{year} so far</span>
					<b>{money0(ytd)}</b>
					<i>Since Jan 1</i>
					<div className="bar" />
				</div>
				<div className="card kpi">
					<span>Open POs</span>
					<b>{money0(openPO)}</b>
					<i>Not yet received</i>
					<div className="bar" />
				</div>
				<div className="card kpi">
					<span>Current plan</span>
					<b>{money0(cost)}</b>
					<i>Lump sum to order</i>
					<div className="bar" />
				</div>
				<div className="card kpi">
					<span>Estimated in total</span>
					<b>{money0(est)}</b>
					<i>Worked out from quotes</i>
					<div className="bar g" />
				</div>
			</div>
			<div className="sec two">
				<div>
					<h2 className="h2">By vendor</h2>
					<div className="card">
						<div className="bars">
							{vendors.map(([key, value]) => (
								<div className="bar2" key={key}>
									<span>{sname(key)}</span>
									<span>
										<i
											style={{
												width: `${Math.max(2, (value / (vendors[0]?.[1] || 1)) * 100)}%`,
											}}
										/>
									</span>
									<span className="num">
										{money0(value)} · {f0((value / (tot || 1)) * 100)}%
									</span>
								</div>
							))}
						</div>
					</div>
				</div>
				<div>
					<h2 className="h2">By quarter</h2>
					<div className="card">
						<div className="bars">
							{quarters.map(([key, value]) => (
								<div className="bar2" key={key}>
									<span>{key}</span>
									<span>
										<i
											style={{
												width: `${Math.max(2, (value / Math.max(1, ...quarters.map((item) => item[1]))) * 100)}%`,
												background: "#22c55e",
											}}
										/>
									</span>
									<span className="num">{money0(value)}</span>
								</div>
							))}
						</div>
					</div>
				</div>
			</div>
			<div className="sec">
				<h2 className="h2">
					Current prices{" "}
					<span className="note">
						latest price from each vendor’s invoices and quotes; edit them in
						Recipes & settings
					</span>
				</h2>
				<div className="card" style={{ padding: "4px 8px" }}>
					<table>
						<thead>
							<tr>
								<th>Item</th>
								<th>Vendor</th>
								<th className="num">Price</th>
								<th>Where it came from</th>
							</tr>
						</thead>
						<tbody>
							{prices.map(([id, item]) => (
								<tr key={id}>
									<td>{item.name}</td>
									<td>{sname(item.sup)}</td>
									<td className="num">
										<b>
											{item.price ? (
												perU(item.price, item.unit || "ea", currency)
											) : (
												<span className="pill warn">No price</span>
											)}
										</b>
									</td>
									<td className="sm mut">{item.priceSrc || ""}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</div>
			<div className="sec">
				<h2 className="h2">
					Invoice ledger{" "}
					<select
						style={{ marginLeft: "auto", fontWeight: 500 }}
						value={led}
						onChange={(event) => setLed(event.target.value)}>
						<option value="">All vendors</option>
						{Object.entries(state.sups)
							.sort((a, b) => a[1].name.localeCompare(b[1].name))
							.map(([id, supplier]) => (
								<option key={id} value={id}>
									{supplier.name}
								</option>
							))}
					</select>
				</h2>
				<div className="card" style={{ padding: "4px 8px" }}>
					<table>
						<thead>
							<tr>
								<th>Date</th>
								<th>Vendor</th>
								<th>Reference</th>
								<th>What</th>
								<th className="num">Amount</th>
								<th>Source</th>
							</tr>
						</thead>
						<tbody>
							{shown.map((row) => (
								<tr key={row.id}>
									<td>{row.date}</td>
									<td>{sname(row.sup)}</td>
									<td>{row.ref}</td>
									<td className="sm">{row.desc}</td>
									<td className="num">
										<b>{money(row.amount)}</b>
									</td>
									<td>
										{row.kind === "estimate" ? (
											<span className="pill rev">Estimate</span>
										) : row.kind === "planner" ? (
											<span className="pill blue">From planner</span>
										) : row.kind === "manual" ? (
											<span className="pill">Added by hand</span>
										) : (
											<span className="pill ok">Email</span>
										)}
									</td>
								</tr>
							))}
						</tbody>
						<tfoot>
							<tr>
								<td colSpan={4}>{led ? sname(led) : "All vendors"}</td>
								<td className="num">
									{money(shown.reduce((sum, row) => sum + (+row.amount || 0), 0))}
								</td>
								<td />
							</tr>
						</tfoot>
					</table>
					<details style={{ padding: "0 10px 10px" }}>
						<summary>Add an invoice by hand</summary>
						<div className="fields" style={{ marginTop: 10 }}>
							<label className="lbl">
								Date
								<input
									type="date"
									value={ledgerDraft.date}
									onChange={(event) =>
										setLedgerDraft({ ...ledgerDraft, date: event.target.value })
									}
								/>
							</label>
							<label className="lbl">
								Vendor
								<select
									value={ledgerDraft.sup}
									onChange={(event) =>
										setLedgerDraft({ ...ledgerDraft, sup: event.target.value })
									}>
									<option value="">Choose…</option>
									{Object.entries(state.sups).map(([id, supplier]) => (
										<option key={id} value={id}>
											{supplier.name}
										</option>
									))}
								</select>
							</label>
							<label className="lbl">
								Reference
								<input
									value={ledgerDraft.ref}
									onChange={(event) =>
										setLedgerDraft({ ...ledgerDraft, ref: event.target.value })
									}
								/>
							</label>
							<label className="lbl">
								What
								<input
									value={ledgerDraft.desc}
									onChange={(event) =>
										setLedgerDraft({ ...ledgerDraft, desc: event.target.value })
									}
								/>
							</label>
							<label className="lbl">
								Amount $
								<input
									type="number"
									step="0.01"
									value={ledgerDraft.amount}
									onChange={(event) =>
										setLedgerDraft({
											...ledgerDraft,
											amount: event.target.value,
										})
									}
								/>
							</label>
						</div>
						<div className="btns">
							<button
								className="pri"
								onClick={async () => {
									const amount = +ledgerDraft.amount;
									if (!amount) {
										onToast("Enter an amount");
										return;
									}
									onState(
										await api<OpsState>("/api/operations/ledger", {
											method: "PUT",
											body: JSON.stringify({
												id: slug(`m${ledgerDraft.ref}`),
												data: {
													date: ledgerDraft.date || today(),
													sup: ledgerDraft.sup,
													ref: ledgerDraft.ref,
													desc: ledgerDraft.desc,
													amount,
													kind: "manual",
												},
											}),
										}),
									);
									onToast("Added to ledger");
								}}>
								Add to ledger
							</button>
						</div>
					</details>
				</div>
			</div>
		</>
	);
}

function SetupView({
	state,
	editF,
	draftF,
	setEditF,
	setDraftF,
	newIng,
	setNewIng,
	newIngSup,
	setNewIngSup,
	newSup,
	setNewSup,
	onAsk,
	onToast,
	onState,
	saveCfg,
}: {
	state: OpsState;
	editF: string | null;
	draftF: OpsFlavor | null;
	setEditF: (value: string | null) => void;
	setDraftF: (value: OpsFlavor | null) => void;
	newIng: string;
	setNewIng: (value: string) => void;
	newIngSup: string;
	setNewIngSup: (value: string) => void;
	newSup: string;
	setNewSup: (value: string) => void;
	onAsk: (
		title: string,
		body: ReactNode,
		ok: () => void | Promise<void>,
		label?: string,
	) => void;
	onToast: (text: string) => void;
	onState: (state: OpsState) => void;
	saveCfg: (patch: Partial<OpsState["cfg"]>) => Promise<void>;
}) {
	const flavors = flavorList(state.flavors);
	const selected = editF === "__new" ? "__new" : editF || flavors[0]?.[0] || "__new";
	const current =
		draftF ||
		(selected === "__new"
			? { name: "", sku: "", order: 99, active: true, recipe: [] }
			: state.flavors[selected]) || {
			name: "",
			sku: "",
			order: 99,
			active: true,
			recipe: [],
		};
	const nav = navList(state.cfg);
	const supplierOptions = (
		<>
			<option value="">No vendor</option>
			{Object.entries(state.sups)
				.sort((a, b) => a[1].name.localeCompare(b[1].name))
				.map(([id, supplier]) => (
					<option key={id} value={id}>
						{supplier.name}
					</option>
				))}
		</>
	);

	async function saveFlavor(id: string, data: OpsFlavor) {
		onState(
			await api<OpsState>("/api/operations/flavors", {
				method: "PUT",
				body: JSON.stringify({ id, data }),
			}),
		);
	}

	async function saveIng(id: string, data: OpsIngredient) {
		onState(
			await api<OpsState>("/api/operations/ingredients", {
				method: "PUT",
				body: JSON.stringify({ id, data }),
			}),
		);
	}

	return (
		<>
			<div className="ph">
				<div>
					<h1>{navLabel(state.cfg, "setup")}</h1>
					<div className="sub">
						Recipes, packaging, prices, vendors and batch settings. Changes save
						for everyone on this page.
					</div>
				</div>
			</div>
			<div className="sec card">
				<h2 className="ct3">Sidebar</h2>
				<div className="fields">
					<label className="lbl">
						Start from a store type
						<select
							defaultValue=""
							onChange={(event) => {
								const preset = PRESETS[event.target.value];
								if (!preset) return;
								saveCfg({
									nav: (Object.keys(MODS) as OpsView[]).map((view) => ({
										v: view,
										label: preset[1][view] || MODS[view],
										on: view !== "spend",
									})),
								});
							}}>
							<option value="">Choose…</option>
							{Object.entries(PRESETS).map(([key, preset]) => (
								<option key={key} value={key}>
									{preset[0]}
								</option>
							))}
						</select>
					</label>
				</div>
				<table>
					<tbody>
						{nav.map((item, index) => (
							<tr key={item.v}>
								<td style={{ width: 40 }}>
									<input
										type="checkbox"
										style={{ width: "auto" }}
										checked={item.on}
										disabled={item.v === "setup"}
										aria-label={`Show ${item.label}`}
										onChange={(event) =>
											saveCfg({
												nav: nav.map((row) =>
													row.v === item.v
														? { ...row, on: event.target.checked }
														: row,
												),
											})
										}
									/>
								</td>
								<td>
									<input
										value={item.label}
										aria-label="Section name"
										onChange={(event) =>
											saveCfg({
												nav: nav.map((row) =>
													row.v === item.v
														? {
																...row,
																label:
																	event.target.value.trim() || MODS[item.v],
															}
														: row,
												),
											})
										}
									/>
								</td>
								<td className="num">
									<button
										className="sm"
										disabled={!index}
										onClick={() => {
											const next = [...nav];
											[next[index - 1], next[index]] = [
												next[index],
												next[index - 1],
											];
											saveCfg({ nav: next });
										}}>
										Move up
									</button>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<div className="sec card">
				<h2 className="ct3">Customize</h2>
				<div className="fields">
					<label className="lbl">
						Brand name
						<input
							defaultValue={state.cfg.brand}
							onBlur={(event) => saveCfg({ brand: event.target.value })}
						/>
					</label>
					<label className="lbl">
						Accent color
						<input
							type="color"
							defaultValue={state.cfg.accent}
							onBlur={(event) => saveCfg({ accent: event.target.value })}
						/>
					</label>
					<label className="lbl">
						Currency code
						<input
							defaultValue={state.cfg.currency}
							onBlur={(event) => saveCfg({ currency: event.target.value })}
						/>
					</label>
					<label className="lbl">
						Ship-to latitude
						<input
							defaultValue={state.cfg.lat}
							onBlur={(event) => saveCfg({ lat: event.target.value })}
						/>
					</label>
					<label className="lbl">
						Ship-to longitude
						<input
							defaultValue={state.cfg.lng}
							onBlur={(event) => saveCfg({ lng: event.target.value })}
						/>
					</label>
				</div>
				<p className="sm mut">Show sections and cards</p>
				<div className="btns">
					{KPI_LABELS.map((label) => (
						<label key={label}>
							<input
								type="checkbox"
								style={{ width: "auto" }}
								checked={!state.cfg.hide?.[label]}
								onChange={() =>
									saveCfg({
										hide: {
											...state.cfg.hide,
											[label]: !state.cfg.hide?.[label],
										},
									})
								}
							/>{" "}
							{label}
						</label>
					))}
				</div>
				<div className="btns">
					{state.sync.shopConnected ? (
						<button
							className="pri"
							onClick={async () => {
								try {
									onToast("Importing from Shopify…");
									const result = await api<{
										state: OpsState;
										imported: number;
									}>("/api/operations/import", { method: "POST" });
									onState(result.state);
									onToast(`Imported ${result.imported} variants`);
								} catch (error) {
									onToast(
										error instanceof Error ? error.message : String(error),
									);
								}
							}}>
							Import from Shopify
						</button>
					) : (
						<a
							className="btn p"
							href={shopInstallHref(state.sync.shopDomain)}>
							Connect Shopify
						</a>
					)}
				</div>
			</div>
			<div className="sec two">
				<section className="card">
					<h2 className="ct3">Product recipes</h2>
					<p className="mut sm" style={{ margin: "6px 0 12px" }}>
						Quantities are per unit, in each material’s own unit. New products
						show up in the calculator right away.
					</p>
					<div className="fields">
						<label className="lbl">
							Product
							<select
								value={selected}
								onChange={(event) => {
									setEditF(event.target.value);
									setDraftF(null);
								}}>
								<option value="__new">+ New product…</option>
								{flavors.map(([id, flavor]) => (
									<option key={id} value={id}>
										{flavor.name}
										{flavor.active === false ? " (inactive)" : ""}
									</option>
								))}
							</select>
						</label>
					</div>
					<div className="fields" style={{ marginTop: 12 }}>
						<label className="lbl">
							Name
							<input
								value={current.name}
								onChange={(event) =>
									setDraftF({ ...current, name: event.target.value })
								}
							/>
						</label>
						<label className="lbl">
							SKU
							<input
								value={current.sku}
								placeholder="SKU"
								onChange={(event) =>
									setDraftF({ ...current, sku: event.target.value })
								}
							/>
						</label>
						<label className="lbl">
							Status
							<select
								value={current.active === false ? "0" : "1"}
								onChange={(event) =>
									setDraftF({
										...current,
										active: event.target.value === "1",
									})
								}>
								<option value="1">Active</option>
								<option value="0">Inactive (hidden from plan)</option>
							</select>
						</label>
					</div>
					<table style={{ marginTop: 12 }}>
						<thead>
							<tr>
								<th>Ingredient</th>
								<th className="num">Qty per unit</th>
								<th />
							</tr>
						</thead>
						<tbody>
							{current.recipe.map((line, index) => (
								<tr key={`${line.ing}-${index}`}>
									<td>
										<select
											value={line.ing}
											onChange={(event) => {
												const recipe = current.recipe.map((row, i) =>
													i === index
														? { ...row, ing: event.target.value }
														: row,
												);
												setDraftF({ ...current, recipe });
											}}>
											{Object.entries(state.ings)
												.filter(([, item]) => item.kind !== "pack")
												.sort((a, b) => a[1].name.localeCompare(b[1].name))
												.map(([id, item]) => (
													<option key={id} value={id}>
														{item.name}
													</option>
												))}
										</select>
									</td>
									<td>
										<input
											type="number"
											step="any"
											min={0}
											value={line.q}
											style={{ textAlign: "right" }}
											onChange={(event) => {
												const recipe = current.recipe.map((row, i) =>
													i === index
														? { ...row, q: +event.target.value || 0 }
														: row,
												);
												setDraftF({ ...current, recipe });
											}}
										/>
									</td>
									<td>
										<button
											className="sm"
											onClick={() =>
												setDraftF({
													...current,
													recipe: current.recipe.filter((_, i) => i !== index),
												})
											}>
											Remove
										</button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
					<p className="sm mut">Recipe total: {current.recipe.length} materials</p>
					<div className="btns">
						<button
							onClick={() =>
								setDraftF({
									...current,
									recipe: [
										...current.recipe,
										{
											ing: Object.keys(state.ings)[0] || "",
											q: 0,
										},
									],
								})
							}>
							Add ingredient row
						</button>
						<button
							className="pri"
							onClick={async () => {
								if (!current.name.trim()) {
									onToast("Give the product a name");
									return;
								}
								const id =
									selected === "__new" ? slug(current.name) : selected;
								await saveFlavor(id, {
									...current,
									recipe: current.recipe
										.filter((line) => line.ing && +line.q > 0)
										.map((line) => ({ ing: line.ing, q: +line.q })),
									order: selected === "__new" ? 99 : current.order,
								});
								setEditF(id);
								setDraftF(null);
								onToast("Product saved");
							}}>
							Save product
						</button>
						{selected !== "__new" ? (
							<button
								onClick={() =>
									onAsk(
										`Delete ${state.flavors[selected]?.name}?`,
										<p>
											Its recipe is removed. Existing POs are not changed.
										</p>,
										async () => {
											onState(
												await api<OpsState>("/api/operations/flavors", {
													method: "DELETE",
													body: JSON.stringify({ id: selected }),
												}),
											);
											setEditF(null);
											setDraftF(null);
										},
									)
								}>
								Delete product
							</button>
						) : null}
					</div>
				</section>
				<section className="card">
					<h2 className="ct3">Batch settings</h2>
					<div className="fields" style={{ marginTop: 12 }}>
						<label className="lbl">
							Ingredient overage %
							<input
								type="number"
								step="0.1"
								defaultValue={state.cfg.overage}
								onBlur={(event) =>
									saveCfg({ overage: +event.target.value || 0 })
								}
							/>
						</label>
						<label className="lbl">
							Packaging spare %
							<input
								type="number"
								step="0.1"
								defaultValue={state.cfg.packOver ?? 2}
								onBlur={(event) =>
									saveCfg({ packOver: +event.target.value || 0 })
								}
							/>
						</label>
						<label className="lbl">
							Bottles per pallet
							<input
								type="number"
								min={0}
								defaultValue={state.cfg.bpp || ""}
								placeholder="Off"
								onBlur={(event) => saveCfg({ bpp: +event.target.value || 0 })}
							/>
						</label>
					</div>
					<div className="fields" style={{ marginTop: 12 }}>
						<label className="lbl">
							Ship-to name
							<input
								defaultValue={state.cfg.shipName}
								onBlur={(event) => saveCfg({ shipName: event.target.value })}
							/>
						</label>
						<label className="lbl">
							Ship-to street address
							<input
								defaultValue={state.cfg.shipAddr}
								onBlur={(event) => saveCfg({ shipAddr: event.target.value })}
							/>
						</label>
						<label className="lbl">
							Signed by (PO emails)
							<input
								defaultValue={state.cfg.sender}
								onBlur={(event) => saveCfg({ sender: event.target.value })}
							/>
						</label>
					</div>
					<h3 className="ct3" style={{ marginTop: 20 }}>
						PO sign-off
					</h3>
					<p className="sm mut" style={{ margin: "4px 0 8px" }}>
						Each PO needs both people to approve it, each from their own
						sign-in, before it can be emailed. The email must match the Puffin
						account they sign in with.
					</p>
					<div className="fields">
						{state.cfg.approvers.map((approver, index) => (
							<div key={approver.key} style={{ display: "contents" }}>
								<label className="lbl">
									Approver {index + 1} name
									<input
										defaultValue={approver.name}
										onBlur={(event) => {
											const next = state.cfg.approvers.map((row, i) =>
												i === index
													? { ...row, name: event.target.value }
													: row,
											);
											saveCfg({ approvers: next });
										}}
									/>
								</label>
								<label className="lbl">
									Approver {index + 1} email
									<input
										defaultValue={approver.email}
										onBlur={(event) => {
											const next = state.cfg.approvers.map((row, i) =>
												i === index
													? {
															...row,
															email: event.target.value.trim().toLowerCase(),
														}
													: row,
											);
											saveCfg({ approvers: next });
										}}
									/>
								</label>
							</div>
						))}
					</div>
				</section>
			</div>
			<div className="sec">
				<h2 className="h2">
					Packaging and tolling{" "}
					<span className="note">counted once per unit, for every flavor</span>
				</h2>
				<div className="card" style={{ padding: "4px 8px" }}>
					<table>
						<thead>
							<tr>
								<th>Item</th>
								<th>Vendor</th>
								<th className="num">Per unit</th>
								<th className="num">Price each</th>
								<th className="num">On hand</th>
								<th>Where the price came from</th>
							</tr>
						</thead>
						<tbody>
							{packs(state.ings).map(([id, item]) => (
								<tr key={id}>
									<td>
										<input
											defaultValue={item.name}
											onBlur={(event) =>
												saveIng(id, {
													...item,
													name: event.target.value.trim() || item.name,
												})
											}
										/>
									</td>
									<td>
										<select
											value={item.sup}
											onChange={(event) =>
												saveIng(id, { ...item, sup: event.target.value })
											}>
											{supplierOptions}
										</select>
									</td>
									<td className="num">
										<input
											type="number"
											min={0}
											step={1}
											defaultValue={item.per || 1}
											style={{ maxWidth: 70, textAlign: "right" }}
											onBlur={(event) =>
												saveIng(id, {
													...item,
													per: Math.max(0, +event.target.value || 0),
												})
											}
										/>
									</td>
									<td className="num">
										<input
											type="number"
											step="0.0001"
											min={0}
											defaultValue={item.price || ""}
											style={{ textAlign: "right", maxWidth: 110 }}
											onBlur={(event) =>
												saveIng(id, {
													...item,
													price: Math.max(0, +event.target.value || 0),
													priceSrc: `Edited by hand ${today()}`,
												})
											}
										/>
									</td>
									<td className="num">
										{item.po === false ? (
											<span className="pill vio">Billed per unit</span>
										) : (
											<input
												type="number"
												step={1}
												min={0}
												defaultValue={item.onHand || ""}
												style={{ textAlign: "right", maxWidth: 100 }}
												onBlur={(event) =>
													saveIng(id, {
														...item,
														onHand: Math.max(0, +event.target.value || 0),
													})
												}
											/>
										)}
									</td>
									<td className="sm mut">{item.priceSrc || ""}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</div>
			<div className="sec">
				<h2 className="h2">Ingredients</h2>
				<div className="card" style={{ padding: "4px 8px" }}>
					<table>
						<thead>
							<tr>
								<th>Ingredient</th>
								<th>Vendor</th>
								<th className="num">Unit price</th>
								<th className="num">On hand</th>
								<th>Unit</th>
							</tr>
						</thead>
						<tbody>
							{Object.entries(state.ings)
								.filter(([, item]) => item.kind !== "pack")
								.sort((a, b) => a[1].name.localeCompare(b[1].name))
								.map(([id, item]) => (
									<tr key={id}>
										<td>
											<input
												defaultValue={item.name}
												onBlur={(event) =>
													saveIng(id, {
														...item,
														name: event.target.value.trim() || item.name,
													})
												}
											/>
										</td>
										<td>
											<select
												value={item.sup}
												onChange={(event) =>
													saveIng(id, { ...item, sup: event.target.value })
												}>
												{supplierOptions}
											</select>
										</td>
										<td className="num">
											<input
												type="number"
												step="0.01"
												min={0}
												defaultValue={item.price || ""}
												style={{ textAlign: "right", maxWidth: 110 }}
												onBlur={(event) =>
													saveIng(id, {
														...item,
														price: Math.max(0, +event.target.value || 0),
														priceSrc: `Edited by hand ${today()}`,
													})
												}
											/>
										</td>
										<td className="num">
											<input
												type="number"
												step="any"
												min={0}
												defaultValue={item.onHand || ""}
												style={{ textAlign: "right" }}
												onBlur={(event) =>
													saveIng(id, {
														...item,
														onHand: Math.max(0, +event.target.value || 0),
													})
												}
											/>
										</td>
										<td>
											<input
												defaultValue={item.unit || "ea"}
												style={{ maxWidth: 70 }}
												onBlur={(event) =>
													saveIng(id, {
														...item,
														unit: event.target.value.trim() || "ea",
													})
												}
											/>
										</td>
									</tr>
								))}
							<tr>
								<td>
									<input
										value={newIng}
										placeholder="New ingredient name"
										onChange={(event) => setNewIng(event.target.value)}
									/>
								</td>
								<td>
									<select
										value={newIngSup}
										onChange={(event) => setNewIngSup(event.target.value)}>
										{supplierOptions}
									</select>
								</td>
								<td />
								<td>
									<button
										onClick={async () => {
											if (!newIng.trim()) return;
											await saveIng(slug(newIng), {
												name: newIng.trim(),
												sup: newIngSup,
												onHand: 0,
												price: 0,
												priceSrc: "",
											});
											setNewIng("");
										}}>
										Add material
									</button>{" "}
									<button
										onClick={async () => {
											if (!newIng.trim()) return;
											await saveIng(slug(newIng), {
												name: newIng.trim(),
												sup: newIngSup,
												kind: "pack",
												per: 1,
												unit: "ea",
												price: 0,
												onHand: 0,
											});
											setNewIng("");
										}}>
										Add as packaging
									</button>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
			<div className="sec">
				<h2 className="h2">
					Vendors{" "}
					<span className="note">
						the first email gets the PO, the others are offered as Cc; latitude
						and longitude place the vendor on the map
					</span>
				</h2>
				<div className="card" style={{ padding: "4px 8px" }}>
					<table>
						<thead>
							<tr>
								<th>Vendor</th>
								<th>PO code</th>
								<th>Emails</th>
								<th>Ships from</th>
								<th>Lat</th>
								<th>Lng</th>
							</tr>
						</thead>
						<tbody>
							{Object.entries(state.sups)
								.sort((a, b) => a[1].name.localeCompare(b[1].name))
								.map(([id, supplier]) => (
									<tr key={id}>
										<td>
											<input
												defaultValue={supplier.name}
												onBlur={(event) =>
													api<OpsState>("/api/operations/suppliers", {
														method: "PUT",
														body: JSON.stringify({
															id,
															data: {
																...supplier,
																name: event.target.value,
															},
														}),
													}).then(onState)
												}
											/>
										</td>
										<td>
											<input
												defaultValue={supplier.code || ""}
												style={{ maxWidth: 80 }}
												onBlur={(event) =>
													api<OpsState>("/api/operations/suppliers", {
														method: "PUT",
														body: JSON.stringify({
															id,
															data: {
																...supplier,
																code: event.target.value,
															},
														}),
													}).then(onState)
												}
											/>
										</td>
										<td>
											<input
												defaultValue={(supplier.emails || []).join(", ")}
												onBlur={(event) =>
													api<OpsState>("/api/operations/suppliers", {
														method: "PUT",
														body: JSON.stringify({
															id,
															data: {
																...supplier,
																emails: parseEmails(event.target.value),
															},
														}),
													}).then(onState)
												}
											/>
										</td>
										<td>
											<input
												defaultValue={supplier.city || ""}
												onBlur={(event) =>
													api<OpsState>("/api/operations/suppliers", {
														method: "PUT",
														body: JSON.stringify({
															id,
															data: {
																...supplier,
																city: event.target.value,
															},
														}),
													}).then(onState)
												}
											/>
										</td>
										<td>
											<input
												type="number"
												step="any"
												defaultValue={supplier.lat ?? ""}
												style={{ maxWidth: 100 }}
												onBlur={(event) =>
													api<OpsState>("/api/operations/suppliers", {
														method: "PUT",
														body: JSON.stringify({
															id,
															data: {
																...supplier,
																lat:
																	event.target.value === ""
																		? ""
																		: +event.target.value,
															},
														}),
													}).then(onState)
												}
											/>
										</td>
										<td>
											<input
												type="number"
												step="any"
												defaultValue={supplier.lng ?? ""}
												style={{ maxWidth: 110 }}
												onBlur={(event) =>
													api<OpsState>("/api/operations/suppliers", {
														method: "PUT",
														body: JSON.stringify({
															id,
															data: {
																...supplier,
																lng:
																	event.target.value === ""
																		? ""
																		: +event.target.value,
															},
														}),
													}).then(onState)
												}
											/>
										</td>
									</tr>
								))}
							<tr>
								<td>
									<input
										value={newSup}
										placeholder="New vendor name"
										onChange={(event) => setNewSup(event.target.value)}
									/>
								</td>
								<td colSpan={5}>
									<button
										onClick={async () => {
											if (!newSup.trim()) return;
											onState(
												await api<OpsState>("/api/operations/suppliers", {
													method: "PUT",
													body: JSON.stringify({
														id: slug(newSup),
														data: {
															name: newSup.trim(),
															code: newSup
																.replace(/[^A-Za-z]/g, "")
																.slice(0, 3)
																.toUpperCase(),
															emails: [],
															city: "",
															lat: "",
															lng: "",
														},
													}),
												}),
											);
											setNewSup("");
										}}>
										Add vendor
									</button>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
		</>
	);
}
