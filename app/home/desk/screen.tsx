"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Calendar, Clock, LayoutGrid, X } from "lucide-react";
import ReactGridLayout, { WidthProvider } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import type { DeskData, Facets } from "@/lib/analytics/desk-types";
import {
	DEFAULT_HOME_LAYOUT,
	isDefaultLayout,
	type ChartType,
	type DashboardWidget,
} from "@/lib/analytics/layout";
import { parseAnalyticsParams } from "@/lib/analytics/params";
import {
	PRESET_GROUPS,
	formatPretty,
	presetLabel,
	resolveCompare,
	resolvePreset,
	weekdayIndex,
	type CompareMode,
} from "@/lib/analytics/range";
import { METRICS } from "@/lib/analytics/registry";
import { HelpdeskShell } from "./shell";
import {
	AgentTable,
	AiChart,
	AnalyticsProvider,
	CsatDonut,
	CsatTimeseries,
	KpiCard,
	LeaderCard,
	SectionHeading,
	StatCard,
	WidgetView,
} from "./widgets";

const Grid = WidthProvider(ReactGridLayout);
const QUERY_KEYS = ["from", "to", "compare", "compareFrom", "compareTo", "businessHours", "status", "agent", "inbox", "label", "csat", "reason"] as const;
const COLORS = ["#1F93FF", "#111827", "#16A34A", "#F97316", "#EF4444", "#7C3AED"];

type Share = { principalType: "user" | "team"; principalId: string; name: string };

export function DashboardScreen({ desk }: { desk: DeskData }) {
	const router = useRouter();
	const pathname = usePathname();
	const search = useSearchParams();
	const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false } } }));
	const [editing, setEditing] = useState(false);
	const [widgets, setWidgets] = useState<DashboardWidget[]>(DEFAULT_HOME_LAYOUT);
	const [saved, setSaved] = useState<DashboardWidget[]>(DEFAULT_HOME_LAYOUT);
	const [dashboardId, setDashboardId] = useState<string | null>(null);
	const [dashboardName, setDashboardName] = useState("Metrics");
	const [selected, setSelected] = useState<string | null>(null);
	const [creating, setCreating] = useState(false);
	const [full, setFull] = useState(false);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);

	useEffect(() => {
		if (search.get("from") && search.get("to")) return;
		const range = resolvePreset("last_7", new Date(), desk.timezone);
		const next = new URLSearchParams(search.toString());
		next.set("from", range.from);
		next.set("to", range.to);
		router.replace(`${pathname}?${next.toString()}`);
	}, [desk.timezone, pathname, router, search]);

	const requestedDashboard = search.get("dashboard");
	useEffect(() => {
		let cancel = false;
		void fetch(`/api/accounts/${desk.accountId}/dashboards`)
			.then((response) => response.json())
			.then((body: { dashboards?: Array<{ id: string; name: string; isDefault: boolean; layout: DashboardWidget[] }> }) => {
				if (cancel) return;
				const list = body.dashboards ?? [];
				const match = requestedDashboard
					? list.find((item) => item.id === requestedDashboard)
					: list.find((item) => item.isDefault);
				if (!match) return;
				setDashboardId(match.id);
				setDashboardName(match.isDefault && match.name === "Home" ? "Metrics" : match.name);
				setWidgets(match.layout);
				setSaved(match.layout);
			})
			.catch(() => undefined);
		return () => {
			cancel = true;
		};
	}, [desk.accountId, requestedDashboard]);

	function write(mutate: (params: URLSearchParams) => void) {
		const next = new URLSearchParams(search.toString());
		mutate(next);
		router.replace(`${pathname}?${next.toString()}`);
	}

	const analyticsSearch = useMemo(() => {
		const next = new URLSearchParams();
		for (const key of QUERY_KEYS) {
			const value = search.get(key);
			if (value) next.set(key, value);
		}
		return next.toString();
	}, [search]);

	const parsed = parseAnalyticsParams({
		from: search.get("from") ?? "",
		to: search.get("to") ?? "",
		compare: (search.get("compare") as CompareMode | null) ?? undefined,
		compareFrom: search.get("compareFrom") ?? undefined,
		compareTo: search.get("compareTo") ?? undefined,
		businessHours: search.get("businessHours") ?? undefined,
		status: search.get("status") ?? undefined,
		agent: search.get("agent") ?? undefined,
		inbox: search.get("inbox") ?? undefined,
		label: search.get("label") ?? undefined,
		csat: search.get("csat") ?? undefined,
		reason: search.get("reason") ?? undefined,
	});
	const facets = desk.facets;
	const designed = !editing && isDefaultLayout(widgets);
	const from = search.get("from") ?? "";
	const to = search.get("to") ?? "";

	async function save() {
		setSaving(true);
		setSaveError(null);
		const response = dashboardId
			? await fetch(`/api/accounts/${desk.accountId}/dashboards/${dashboardId}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ layout: widgets }),
				})
			: await fetch(`/api/accounts/${desk.accountId}/dashboards`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ name: "Metrics", isDefault: true, startFrom: "home", layout: widgets }),
				});
		setSaving(false);
		const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
		if (!response.ok) {
			setSaveError(body.error || "Couldn't save the dashboard.");
			return;
		}
		if (body.id) setDashboardId(body.id);
		setSaved(widgets);
		setEditing(false);
	}

	return (
		<QueryClientProvider client={client}>
			<AnalyticsProvider value={{ accountId: desk.accountId, search: analyticsSearch }}>
				<HelpdeskShell
					desk={desk}
					active="metrics-dashboard"
					title={dashboardName}
					fullScreen={full}
					onFullScreen={editing ? undefined : setFull}
					actions={
						editing ? (
							<div className="flex flex-wrap items-center justify-end gap-2">
								<Pill onClick={() => setWidgets([])}>Remove all widgets</Pill>
								<Pill onClick={() => setWidgets(DEFAULT_HOME_LAYOUT)}>Reset to default</Pill>
								<Pill onClick={() => { setWidgets(saved); setEditing(false); setSelected(null); }}>Cancel</Pill>
								<button type="button" disabled={saving} onClick={() => void save()} className="rounded-full bg-black px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-60">
									{saving ? "Saving" : "Save"}
								</button>
							</div>
						) : (
							<>
								<button type="button" aria-label="Customize" className="rounded-full border border-[#E5E7EB] bg-white p-2" onClick={() => setEditing(true)}>
									<LayoutGrid className="h-4 w-4" />
								</button>
								<button type="button" className="rounded-full bg-black px-3.5 py-1.5 text-[13px] font-medium text-white" onClick={() => setCreating(true)}>
									Create dashboard
								</button>
							</>
						)
					}>
					<div className={`flex min-h-full ${editing ? "" : "flex-col"}`}>
						<div className="min-w-0 flex-1 px-5 pb-8">
							{editing ? (
								<p className="mb-3 text-[12px] text-[#6B7280]">
									Drag to move, resize from the corner, and add widgets from the gallery. Nothing is saved until you press Save.
									{saveError ? <span className="ml-2 text-red-600">{saveError}</span> : null}
								</p>
							) : (
								<Toolbar
									desk={desk}
									from={from}
									to={to}
									facets={facets}
									onWrite={write}
								/>
							)}
							{parsed.ok || !from || !to ? null : <p className="mb-3 text-sm text-red-600">{parsed.error}</p>}
							{widgets.length === 0 ? (
								<div className="rounded-xl bg-white p-8 text-sm text-[#6B7280] shadow-[var(--hd-shadow)]">
									This dashboard is empty. Add charts from the gallery.
								</div>
							) : designed ? (
								<DesignedHome />
							) : (
								<Grid
									cols={12}
									rowHeight={28}
									margin={[16, 16]}
									containerPadding={[0, 0]}
									isDraggable={editing}
									isResizable={editing}
									resizeHandles={["se"]}
									layout={widgets.map((widget) => ({ i: widget.id, x: widget.x, y: widget.y, w: widget.w, h: widget.h, minW: 2, minH: 2 }))}
									onLayoutChange={(layout) => {
										setWidgets((current) => {
											let changed = false;
											const next = current.map((widget) => {
												const item = layout.find((entry) => entry.i === widget.id);
												if (!item || (item.x === widget.x && item.y === widget.y && item.w === widget.w && item.h === widget.h)) return widget;
												changed = true;
												return { ...widget, x: item.x, y: item.y, w: item.w, h: item.h };
											});
											return changed ? next : current;
										});
									}}>
									{widgets.map((widget) => (
										<div key={widget.id} onClick={() => editing && setSelected(widget.id)} className={selected === widget.id && editing ? "rounded-xl ring-2 ring-[#1F93FF]" : ""}>
											<WidgetView widget={widget} />
										</div>
									))}
								</Grid>
							)}
						</div>
						{editing ? (
							<Gallery
								selected={widgets.find((widget) => widget.id === selected) ?? null}
								onChange={(next) => setWidgets((current) => current.map((widget) => (widget.id === next.id ? next : widget)))}
								onRemove={(id) => {
									setWidgets((current) => current.filter((widget) => widget.id !== id));
									setSelected(null);
								}}
								onAdd={(widget) => {
									setWidgets((current) => [...current, widget]);
									setSelected(widget.id);
								}}
							/>
						) : null}
					</div>
				</HelpdeskShell>
				{creating ? (
					<CreateDashboard
						accountId={desk.accountId}
						onClose={() => setCreating(false)}
						onCreated={(id) => {
							setCreating(false);
							write((params) => params.set("dashboard", id));
						}}
					/>
				) : null}
			</AnalyticsProvider>
		</QueryClientProvider>
	);
}

function DesignedHome() {
	return (
		<div className="space-y-4">
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
				{["median_first_response", "median_resolution", "messages_per_ticket", "escalation_rate", "one_touch"].map((metric) => (
					<KpiCard key={metric} metric={metric} />
				))}
			</div>
			<div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]">
				<AiChart />
				<CsatDonut />
			</div>
			<CsatTimeseries />
			<SectionHeading title="Support volume" />
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
				<StatCard metric="total_conversations" />
				<StatCard metric="backlog" />
				<StatCard metric="closed" />
				<StatCard metric="unique_messaged" />
			</div>
			<SectionHeading title="Leaderboard" />
			<div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
				<LeaderCard board="topCsat" />
				<LeaderCard board="fastestResponse" />
				<LeaderCard board="bestOneTouch" />
				<LeaderCard board="fastestResolution" />
			</div>
			<SectionHeading title="Agent performance" />
			<AgentTable />
		</div>
	);
}

function Pill({ children, onClick }: { children: ReactNode; onClick: () => void }) {
	return (
		<button type="button" onClick={onClick} className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1.5 text-[13px]">
			{children}
		</button>
	);
}

function Toolbar({
	desk,
	from,
	to,
	facets,
	onWrite,
}: {
	desk: DeskData;
	from: string;
	to: string;
	facets: Facets;
	onWrite: (mutate: (params: URLSearchParams) => void) => void;
}) {
	const search = useSearchParams();
	const compare = (search.get("compare") as CompareMode | null) ?? "none";
	const label = from && to ? presetLabel(from, to, new Date(), desk.timezone) : "Last 7 days";
	const compareLabel =
		compare === "previous_period" ? "Previous period" : compare === "previous_year" ? "Previous year" : compare === "previous_year_dow" ? "Previous year (match day of week)" : compare === "custom" ? "Custom range" : "No comparison";
	const chips = [
		...split(search.get("status")).map((value) => ({ key: "status", value, label: facets.statuses.find((item) => item.id === value)?.name ?? value })),
		...split(search.get("agent")).map((value) => ({ key: "agent", value, label: facets.agents.find((item) => item.id === value)?.name ?? value })),
		...split(search.get("inbox")).map((value) => ({ key: "inbox", value, label: facets.inboxes.find((item) => item.id === value)?.name ?? value })),
		...split(search.get("label")).map((value) => ({ key: "label", value, label: facets.labels.find((item) => item.id === value)?.name ?? value })),
		...split(search.get("csat")).map((value) => ({ key: "csat", value, label: `${value} star` })),
		...split(search.get("reason")).map((value) => ({ key: "reason", value, label: facets.reasons.find((item) => item.id === value)?.name ?? value })),
	];
	return (
		<div className="mb-4">
			<div className="flex flex-wrap items-center gap-2">
				<DateControl label={label} from={from} to={to} timezone={desk.timezone} onApply={(nextFrom, nextTo) => onWrite((params) => { params.set("from", nextFrom); params.set("to", nextTo); })} />
				<CompareControl label={compareLabel} mode={compare} from={from} to={to} timezone={desk.timezone} onPick={(mode, range) => onWrite((params) => {
					if (mode === "none") {
						params.delete("compare");
						params.delete("compareFrom");
						params.delete("compareTo");
						return;
					}
					params.set("compare", mode);
					if (mode === "custom" && range) {
						params.set("compareFrom", range.from);
						params.set("compareTo", range.to);
					} else {
						params.delete("compareFrom");
						params.delete("compareTo");
					}
				})} />
				<button
					type="button"
					aria-pressed={search.get("businessHours") === "1"}
					onClick={() => onWrite((params) => {
						if (params.get("businessHours") === "1") params.delete("businessHours");
						else params.set("businessHours", "1");
					})}
					className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] ${search.get("businessHours") === "1" ? "border-[#1F93FF] bg-[#E8F3FF]" : "border-[#E5E7EB] bg-white"}`}>
					<Clock className="h-3.5 w-3.5" /> Business hours
				</button>
				<FilterMenu facets={facets} onWrite={onWrite} />
			</div>
			{chips.length ? (
				<div className="mt-2 flex flex-wrap gap-2">
					{chips.map((chip) => (
						<button
							key={`${chip.key}-${chip.value}`}
							type="button"
							className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[12px] shadow-[var(--hd-shadow)]"
							onClick={() => onWrite((params) => {
								const next = split(params.get(chip.key)).filter((value) => value !== chip.value);
								if (next.length) params.set(chip.key, next.join(","));
								else params.delete(chip.key);
							})}>
							{chip.label} <X className="h-3 w-3" />
						</button>
					))}
				</div>
			) : null}
		</div>
	);
}

function split(value: string | null) {
	return value ? value.split(",").filter(Boolean) : [];
}

function DateControl({
	label,
	from,
	to,
	timezone,
	onApply,
}: {
	label: string;
	from: string;
	to: string;
	timezone: string;
	onApply: (from: string, to: string) => void;
}) {
	const [open, setOpen] = useState(false);
	const [draftFrom, setDraftFrom] = useState(from);
	const [draftTo, setDraftTo] = useState(to);
	const [cursor, setCursor] = useState(from.slice(0, 7) || new Date().toISOString().slice(0, 7));
	return (
		<div className="relative">
			<button type="button" className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3 py-1.5 text-[13px]" onClick={() => { setDraftFrom(from); setDraftTo(to); setOpen((value) => !value); }}>
				<Calendar className="h-3.5 w-3.5" /> {label}
			</button>
			{open ? (
				<div className="absolute left-0 top-full z-30 mt-2 flex w-[640px] max-w-[90vw] rounded-xl bg-white p-3 shadow-xl">
					<div className="w-44 shrink-0 border-r border-[#F3F4F6] pr-2">
						{PRESET_GROUPS.map((group, index) => (
							<div key={group[0]?.id} className={index ? "mt-2 border-t border-[#F3F4F6] pt-2" : ""}>
								{group.map((preset) => (
									<button key={preset.id} type="button" className="block w-full rounded-md px-2 py-1 text-left text-[13px] hover:bg-[#F3F4F6]" onClick={() => {
										const range = resolvePreset(preset.id, new Date(), timezone);
										setDraftFrom(range.from);
										setDraftTo(range.to);
									}}>{preset.label}</button>
								))}
							</div>
						))}
					</div>
					<div className="min-w-0 flex-1 pl-3">
						<div className="mb-3 grid grid-cols-2 gap-2">
							<label className="text-[12px] text-[#6B7280]">Start date
								<input type="date" value={draftFrom} onChange={(event) => setDraftFrom(event.target.value)} className="mt-1 w-full rounded-md border border-[#E5E7EB] px-2 py-1 text-[13px]" />
							</label>
							<label className="text-[12px] text-[#6B7280]">End date
								<input type="date" value={draftTo} onChange={(event) => setDraftTo(event.target.value)} className="mt-1 w-full rounded-md border border-[#E5E7EB] px-2 py-1 text-[13px]" />
							</label>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<Month month={cursor} from={draftFrom} to={draftTo} onShift={setCursor} showNav onPick={(iso) => pickRange(iso, draftFrom, draftTo, setDraftFrom, setDraftTo)} />
							<Month month={nextMonth(cursor)} from={draftFrom} to={draftTo} onPick={(iso) => pickRange(iso, draftFrom, draftTo, setDraftFrom, setDraftTo)} />
						</div>
						<div className="mt-3 flex justify-end gap-2">
							<button type="button" className="rounded-full px-3 py-1.5 text-[13px]" onClick={() => setOpen(false)}>Cancel</button>
							<button type="button" className="rounded-full bg-black px-3 py-1.5 text-[13px] text-white" onClick={() => { if (draftFrom && draftTo && draftTo >= draftFrom) { onApply(draftFrom, draftTo); setOpen(false); } }}>Apply</button>
						</div>
					</div>
				</div>
			) : null}
		</div>
	);
}

function CompareControl({
	label,
	mode,
	from,
	to,
	timezone,
	onPick,
}: {
	label: string;
	mode: CompareMode;
	from: string;
	to: string;
	timezone: string;
	onPick: (mode: CompareMode, range?: { from: string; to: string }) => void;
}) {
	const [open, setOpen] = useState(false);
	const [draftFrom, setDraftFrom] = useState(from);
	const [draftTo, setDraftTo] = useState(to);
	const options: { id: CompareMode; label: string }[] = [
		{ id: "none", label: "No comparison" },
		{ id: "previous_period", label: "Previous period" },
		{ id: "previous_year", label: "Previous year" },
		{ id: "previous_year_dow", label: "Previous year (match day of week)" },
	];
	const preview = from && to ? resolveCompare(from, to, "previous_period") : null;
	return (
		<div className="relative">
			<button type="button" className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1.5 text-[13px]" onClick={() => setOpen((value) => !value)}>
				Compare: {label}
			</button>
			{open ? (
				<div className="absolute left-0 top-full z-30 mt-2 w-[420px] rounded-xl bg-white p-3 shadow-xl">
					{options.map((option) => (
						<button key={option.id} type="button" className={`block w-full rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-[#F3F4F6] ${mode === option.id ? "font-medium" : ""}`} onClick={() => { onPick(option.id); setOpen(false); }}>
							{option.label}
							{option.id === "previous_period" && preview ? <span className="ml-2 text-[#6B7280]">{formatPretty(preview.from)} – {formatPretty(preview.to)}</span> : null}
						</button>
					))}
					<p className="mt-2 border-t border-[#F3F4F6] pt-2 text-[12px] text-[#6B7280]">Custom range</p>
					<div className="mt-2 grid grid-cols-2 gap-2">
						<input type="date" value={draftFrom} onChange={(event) => setDraftFrom(event.target.value)} className="rounded-md border border-[#E5E7EB] px-2 py-1 text-[13px]" />
						<input type="date" value={draftTo} onChange={(event) => setDraftTo(event.target.value)} className="rounded-md border border-[#E5E7EB] px-2 py-1 text-[13px]" />
					</div>
					<p className="mt-1 text-[11px] text-[#6B7280]">{timezone}</p>
					<div className="mt-3 flex justify-end gap-2">
						<button type="button" className="rounded-full px-3 py-1.5 text-[13px]" onClick={() => setOpen(false)}>Cancel</button>
						<button type="button" className="rounded-full bg-black px-3 py-1.5 text-[13px] text-white" onClick={() => { if (draftFrom && draftTo && draftTo >= draftFrom) { onPick("custom", { from: draftFrom, to: draftTo }); setOpen(false); } }}>Apply</button>
					</div>
				</div>
			) : null}
		</div>
	);
}

function FilterMenu({
	facets,
	onWrite,
}: {
	facets: Facets;
	onWrite: (mutate: (params: URLSearchParams) => void) => void;
}) {
	const search = useSearchParams();
	const [open, setOpen] = useState<string | null>(null);
	const groups = [
		{ key: "status", label: "Status", options: facets.statuses },
		{ key: "agent", label: "Agent", options: facets.agents },
		{ key: "inbox", label: "Inbox", options: facets.inboxes },
		{ key: "label", label: "Label", options: facets.labels },
		{ key: "csat", label: "CSAT", options: [1, 2, 3, 4, 5].map((star) => ({ id: String(star), name: `${star} star` })) },
		{ key: "reason", label: "Contact reason", options: facets.reasons },
	];
	return (
		<div className="relative">
			<button type="button" className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1.5 text-[13px]" onClick={() => setOpen(open ? null : "root")}>
				Filter
			</button>
			{open ? (
				<div className="absolute left-0 top-full z-30 mt-2 flex rounded-xl bg-white p-1 shadow-xl">
					<ul className="w-40">
						{groups.map((group) => (
							<li key={group.key}>
								<button type="button" className={`block w-full rounded-md px-3 py-1.5 text-left text-[13px] hover:bg-[#F3F4F6] ${open === group.key ? "bg-[#F3F4F6]" : ""}`} onClick={() => setOpen(group.key)}>
									{group.label}
								</button>
							</li>
						))}
					</ul>
					{open !== "root" ? (
						<ul className="max-h-64 w-52 overflow-auto border-l border-[#F3F4F6] p-1">
							{groups.find((group) => group.key === open)?.options.map((option) => {
								const selected = split(search.get(open)).includes(option.id);
								return (
									<li key={option.id}>
										<label className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-[#F3F4F6]">
											<input
												type="checkbox"
												checked={selected}
												onChange={() => onWrite((params) => {
													const next = new Set(split(params.get(open)));
													if (next.has(option.id)) next.delete(option.id);
													else next.add(option.id);
													if (next.size) params.set(open, [...next].join(","));
													else params.delete(open);
												})}
											/>
											<span className="whitespace-nowrap">{option.name}</span>
										</label>
									</li>
								);
							})}
						</ul>
					) : null}
				</div>
			) : null}
		</div>
	);
}

function Month({
	month,
	from,
	to,
	onPick,
	onShift,
	showNav,
}: {
	month: string;
	from: string;
	to: string;
	onPick: (iso: string) => void;
	onShift?: (month: string) => void;
	showNav?: boolean;
}) {
	const [year, monthNumber] = month.split("-").map(Number);
	const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
	const lead = weekdayIndex(`${month}-01`);
	const cells = [...Array.from({ length: lead }, () => null), ...Array.from({ length: days }, (_, index) => index + 1)];
	return (
		<div>
			<div className="mb-2 flex items-center justify-between text-[13px] font-medium">
				{showNav ? <button type="button" onClick={() => onShift?.(shiftMonth(month, -1))} aria-label="Previous month">‹</button> : <span />}
				{new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}
				{showNav ? <button type="button" onClick={() => onShift?.(shiftMonth(month, 1))} aria-label="Next month">›</button> : <span />}
			</div>
			<div className="grid grid-cols-7 text-center text-[11px] text-[#6B7280]">
				{"Su Mo Tu We Th Fr Sa".split(" ").map((day) => <span key={day}>{day}</span>)}
			</div>
			<div className="mt-1 grid grid-cols-7 text-center text-[12px]">
				{cells.map((day, index) => {
					if (!day) return <span key={`e-${index}`} />;
					const iso = `${month}-${String(day).padStart(2, "0")}`;
					const active = iso >= from && iso <= to && from && to;
					return (
						<button key={iso} type="button" onClick={() => onPick(iso)} className={`rounded-md py-1 ${active ? "bg-[#1F93FF] text-white" : "hover:bg-[#F3F4F6]"}`}>
							{day}
						</button>
					);
				})}
			</div>
		</div>
	);
}

function pickRange(iso: string, from: string, to: string, setFrom: (value: string) => void, setTo: (value: string) => void) {
	if (!from || !to || from !== to) {
		setFrom(iso);
		setTo(iso);
		return;
	}
	if (iso < from) {
		setFrom(iso);
		setTo(from);
	} else setTo(iso);
}

function nextMonth(month: string) {
	return shiftMonth(month, 1);
}

function shiftMonth(month: string, delta: number) {
	const [year, monthNumber] = month.split("-").map(Number);
	const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
	return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function Gallery({
	selected,
	onChange,
	onRemove,
	onAdd,
}: {
	selected: DashboardWidget | null;
	onChange: (widget: DashboardWidget) => void;
	onRemove: (id: string) => void;
	onAdd: (widget: DashboardWidget) => void;
}) {
	const [chartOpen, setChartOpen] = useState(false);
	const [metric, setMetric] = useState(METRICS[0]?.key ?? "total_conversations");
	const [chartType, setChartType] = useState<ChartType>("line");
	function add(partial: Omit<DashboardWidget, "id" | "x" | "y" | "w" | "h"> & Partial<DashboardWidget>) {
		onAdd({
			id: `w-${Date.now().toString(36)}`,
			x: 0,
			y: 80,
			w: partial.w ?? 6,
			h: partial.h ?? 8,
			...partial,
		});
	}
	return (
		<aside className="w-72 shrink-0 border-l border-[#E5E7EB] bg-white p-4">
			{selected ? (
				<div className="mb-4 border-b border-[#F3F4F6] pb-4">
					<p className="text-sm font-medium">Widget settings</p>
					<p className="mt-2 text-[12px] text-[#6B7280]">Colors</p>
					<div className="mt-2 flex gap-2">
						{COLORS.map((color) => (
							<button key={color} type="button" aria-label={color} className="h-6 w-6 rounded-full" style={{ background: color }} onClick={() => onChange({ ...selected, color })} />
						))}
					</div>
					{selected.type === "text" ? (
						<div className="mt-3 space-y-2 text-[13px]">
							<input value={selected.text ?? ""} onChange={(event) => onChange({ ...selected, text: event.target.value })} className="w-full rounded-md border border-[#E5E7EB] px-2 py-1" />
							<select value={selected.size ?? "md"} onChange={(event) => onChange({ ...selected, size: event.target.value as DashboardWidget["size"] })} className="w-full rounded-md border border-[#E5E7EB] px-2 py-1">
								<option value="sm">Small</option>
								<option value="md">Medium</option>
								<option value="lg">Large</option>
							</select>
							<select value={selected.weight ?? "regular"} onChange={(event) => onChange({ ...selected, weight: event.target.value as DashboardWidget["weight"] })} className="w-full rounded-md border border-[#E5E7EB] px-2 py-1">
								<option value="regular">Regular</option>
								<option value="medium">Medium</option>
								<option value="bold">Bold</option>
							</select>
						</div>
					) : null}
					{selected.type === "section" || selected.type === "group" ? (
						<div className="mt-3 space-y-2">
							<input value={selected.title ?? ""} placeholder="Title" onChange={(event) => onChange({ ...selected, title: event.target.value })} className="w-full rounded-md border border-[#E5E7EB] px-2 py-1 text-[13px]" />
							{selected.type === "section" ? <input value={selected.description ?? ""} placeholder="Description" onChange={(event) => onChange({ ...selected, description: event.target.value })} className="w-full rounded-md border border-[#E5E7EB] px-2 py-1 text-[13px]" /> : null}
							{selected.type === "group" ? (
								<select value={selected.variant ?? "card"} onChange={(event) => onChange({ ...selected, variant: event.target.value as "card" | "plain" })} className="w-full rounded-md border border-[#E5E7EB] px-2 py-1 text-[13px]">
									<option value="card">Card</option>
									<option value="plain">Plain</option>
								</select>
							) : null}
						</div>
					) : null}
					{selected.type === "banner" ? (
						<input value={selected.message ?? ""} onChange={(event) => onChange({ ...selected, message: event.target.value })} className="mt-3 w-full rounded-md border border-[#E5E7EB] px-2 py-1 text-[13px]" />
					) : null}
					<button type="button" className="mt-3 text-[13px] text-red-600" onClick={() => onRemove(selected.id)}>Remove</button>
				</div>
			) : null}
			<p className="text-sm font-semibold">Widgets</p>
			<button type="button" className="mt-3 w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-left text-[13px]" onClick={() => setChartOpen((value) => !value)}>
				+ Add chart
			</button>
			{chartOpen ? (
				<div className="mt-2 space-y-2 rounded-lg bg-[#F7F7F7] p-2 text-[13px]">
					<p className="text-[12px] text-[#6B7280]">A metric drawn as the chart you picked</p>
					<select value={metric} onChange={(event) => setMetric(event.target.value)} className="w-full rounded-md border border-[#E5E7EB] bg-white px-2 py-1">
						{METRICS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
					</select>
					<select value={chartType} onChange={(event) => setChartType(event.target.value as ChartType)} className="w-full rounded-md border border-[#E5E7EB] bg-white px-2 py-1">
						<option value="number">Number</option>
						<option value="line">Line</option>
						<option value="bar">Bar</option>
						<option value="donut">Donut</option>
						<option value="table">Table</option>
					</select>
					<button type="button" className="rounded-full bg-black px-3 py-1 text-white" onClick={() => add({ type: "chart", metric, chartType, w: 6, h: 8 })}>Add</button>
				</div>
			) : null}
			<p className="mt-4 text-[12px] font-medium uppercase tracking-wide text-[#6B7280]">Layout widgets</p>
			<div className="mt-2 grid grid-cols-2 gap-2 text-[13px]">
				<button type="button" className="rounded-lg border border-[#E5E7EB] px-2 py-2" onClick={() => add({ type: "group", title: "Group", variant: "card", w: 6, h: 6 })}>Group</button>
				<button type="button" className="rounded-lg border border-[#E5E7EB] px-2 py-2" onClick={() => add({ type: "section", title: "Section", description: "", w: 12, h: 2 })}>Section</button>
				<button type="button" className="rounded-lg border border-[#E5E7EB] px-2 py-2" onClick={() => add({ type: "text", text: "Add a note", size: "md", weight: "regular", w: 6, h: 3 })}>Text</button>
				<button type="button" className="rounded-lg border border-[#E5E7EB] px-2 py-2" onClick={() => add({ type: "banner", message: "A short announcement", color: "#111827", w: 12, h: 2 })}>Banner</button>
				<button type="button" className="rounded-lg border border-[#E5E7EB] px-2 py-2" onClick={() => add({ type: "divider", w: 12, h: 1 })}>Divider</button>
				<button type="button" className="rounded-lg border border-[#E5E7EB] px-2 py-2" onClick={() => add({ type: "spacer", w: 12, h: 2 })}>Spacer</button>
			</div>
		</aside>
	);
}

function CreateDashboard({
	accountId,
	onClose,
	onCreated,
}: {
	accountId: string;
	onClose: () => void;
	onCreated: (id: string) => void;
}) {
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [startFrom, setStartFrom] = useState<"home" | "blank">("home");
	const [query, setQuery] = useState("");
	const [people, setPeople] = useState<Array<{ id: string; name: string; kind: "user" | "team" }>>([]);
	const [shares, setShares] = useState<Share[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	useEffect(() => {
		const handle = setTimeout(() => {
			void fetch(`/api/accounts/${accountId}/directory?q=${encodeURIComponent(query)}`)
				.then((response) => response.json())
				.then((body: { people?: Array<{ id: string; name: string; kind: "user" | "team" }> }) => setPeople(body.people ?? []))
				.catch(() => setPeople([]));
		}, 200);
		return () => clearTimeout(handle);
	}, [accountId, query]);

	async function create() {
		if (!name.trim()) {
			setError("Name the dashboard before creating it.");
			return;
		}
		setPending(true);
		const response = await fetch(`/api/accounts/${accountId}/dashboards`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				name: name.trim(),
				description: description.trim(),
				startFrom,
				shares: shares.map(({ principalType, principalId }) => ({ principalType, principalId })),
			}),
		});
		setPending(false);
		const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
		if (!response.ok || !body.id) {
			setError(body.error || "Couldn't create the dashboard.");
			return;
		}
		onCreated(body.id);
	}

	return (
		<div className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4">
			<div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
				<div className="flex items-center justify-between">
					<h2 className="text-lg font-semibold">New dashboard</h2>
					<button type="button" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></button>
				</div>
				<label className="mt-4 block text-[13px]">Name*
					<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Weekly team review" className="mt-1 w-full rounded-lg border border-[#E5E7EB] px-3 py-2" />
				</label>
				<label className="mt-3 block text-[13px]">Description
					<input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What this dashboard is for" className="mt-1 w-full rounded-lg border border-[#E5E7EB] px-3 py-2" />
				</label>
				<p className="mt-4 text-[13px] font-medium">Start from</p>
				<div className="mt-2 grid grid-cols-2 gap-2">
					<button type="button" onClick={() => setStartFrom("home")} className={`rounded-xl border p-3 text-left ${startFrom === "home" ? "border-black" : "border-[#E5E7EB]"}`}>
						<span className="block text-sm font-medium">Home dashboard</span>
						<span className="mt-1 block text-[12px] text-[#6B7280]">The same widgets as Home, ready to change</span>
					</button>
					<button type="button" onClick={() => setStartFrom("blank")} className={`rounded-xl border p-3 text-left ${startFrom === "blank" ? "border-black" : "border-[#E5E7EB]"}`}>
						<span className="block text-sm font-medium">Blank</span>
						<span className="mt-1 block text-[12px] text-[#6B7280]">An empty canvas, add charts yourself</span>
					</button>
				</div>
				<p className="mt-4 text-[13px] font-medium">General access</p>
				<p className="mt-1 rounded-lg bg-[#F7F7F7] px-3 py-2 text-[13px]">Restricted. Only you and people you add can open it.</p>
				<p className="mt-4 text-[13px] font-medium">People and teams</p>
				<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people or teams" className="mt-1 w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-[13px]" />
				<p className="mt-1 text-[12px] text-[#6B7280]">Add people or teams to share this dashboard. You own it and always have full access.</p>
				<ul className="mt-2 max-h-32 overflow-auto">
					{people.filter((person) => !shares.some((share) => share.principalId === person.id)).map((person) => (
						<li key={person.id}>
							<button type="button" className="block w-full rounded-md px-2 py-1 text-left text-[13px] hover:bg-[#F3F4F6]" onClick={() => setShares((current) => [...current, { principalType: person.kind, principalId: person.id, name: person.name }])}>
								{person.name} <span className="text-[#6B7280]">{person.kind}</span>
							</button>
						</li>
					))}
				</ul>
				<div className="mt-2 flex flex-wrap gap-2">
					{shares.map((share) => (
						<button key={share.principalId} type="button" className="rounded-full bg-[#F3F4F6] px-2 py-1 text-[12px]" onClick={() => setShares((current) => current.filter((item) => item.principalId !== share.principalId))}>
							{share.name} ×
						</button>
					))}
				</div>
				{error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
				<div className="mt-5 flex justify-end gap-2">
					<button type="button" className="rounded-full px-3 py-1.5 text-[13px]" onClick={onClose}>Cancel</button>
					<button type="button" disabled={pending} className="rounded-full bg-black px-3 py-1.5 text-[13px] text-white disabled:opacity-60" onClick={() => void create()}>Create dashboard</button>
				</div>
			</div>
		</div>
	);
}
