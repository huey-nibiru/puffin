"use client";

import {
	createContext,
	useContext,
	useId,
	useState,
	type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import {
	Area,
	AreaChart,
	Bar,
	BarChart,
	Cell,
	Line,
	LineChart,
	Pie,
	PieChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import {
	formatCount,
	formatDecimal,
	formatDelta,
	formatDuration,
	formatPercent,
} from "@/lib/analytics/format";
import type { DashboardWidget } from "@/lib/analytics/layout";
import { metricByKey, metricSeries, METRICS } from "@/lib/analytics/registry";
import { formatPretty } from "@/lib/analytics/range";
import type { AgentPerformanceRow, Snapshot } from "@/lib/analytics/types";

const STAR_COLORS = ["#EF4444", "#F97316", "#FBBF24", "#4ADE80", "#16A34A"];

type AnalyticsContextValue = {
	accountId: string;
	search: string;
};

const AnalyticsContext = createContext<AnalyticsContextValue | null>(null);

export function AnalyticsProvider({
	value,
	children,
}: {
	value: AnalyticsContextValue;
	children: ReactNode;
}) {
	return <AnalyticsContext.Provider value={value}>{children}</AnalyticsContext.Provider>;
}

function useSnapshot(metric: string) {
	const ctx = useContext(AnalyticsContext);
	const query = useQuery({
		queryKey: ["analytics", ctx?.accountId, metric, ctx?.search],
		enabled: Boolean(ctx),
		queryFn: async () => {
			const response = await fetch(
				`/api/accounts/${ctx?.accountId}/analytics/widget?metric=${metric}&${ctx?.search ?? ""}`,
			);
			const body = (await response.json()) as { snapshot?: Snapshot; error?: string };
			if (!response.ok || !body.snapshot) throw new Error(body.error || "Couldn't load this widget.");
			return body.snapshot;
		},
	});
	if (!ctx) return { snapshot: undefined, isLoading: true, error: null as Error | null, refetch: () => {} };
	return {
		snapshot: query.data,
		isLoading: query.isLoading,
		error: query.error instanceof Error ? query.error : null,
		refetch: () => void query.refetch(),
	};
}

export function Card({
	children,
	className = "",
	color,
}: {
	children: ReactNode;
	className?: string;
	color?: string;
}) {
	return (
		<section
			className={`flex h-full flex-col rounded-xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,.04),0_1px_3px_rgba(0,0,0,.06)] ${className}`}
			style={color ? { boxShadow: `inset 3px 0 0 ${color}, var(--hd-shadow)` } : undefined}>
			{children}
		</section>
	);
}

export function WidgetSkeleton({ className = "h-40" }: { className?: string }) {
	return <div className={`hd-shimmer rounded-xl ${className}`} />;
}

function Delta({
	deltaPct,
	lowerIsBetter,
}: {
	deltaPct: number | null;
	lowerIsBetter: boolean;
}) {
	const label = formatDelta(deltaPct);
	if (deltaPct == null || label == null) return null;
	const improved = lowerIsBetter ? deltaPct < 0 : deltaPct > 0;
	const color = deltaPct === 0 ? "text-[#6B7280]" : improved ? "text-emerald-600" : "text-red-500";
	const arrow = deltaPct > 0 ? "↑" : deltaPct < 0 ? "↓" : "→";
	return (
		<span className={`text-[12px] font-medium ${color}`}>
			{arrow} {label}
		</span>
	);
}

function Title({ children, tip }: { children: ReactNode; tip: string }) {
	return (
		<span className="group relative inline-block max-w-full">
			<span className="cursor-help text-[12px] text-[#52525B] underline decoration-dotted underline-offset-2">
				{children}
			</span>
			<span className="pointer-events-none absolute left-0 top-full z-20 mt-1 hidden w-64 rounded-lg bg-[#111827] px-3 py-2 text-left text-[12px] font-normal leading-5 text-white shadow-lg group-hover:block">
				{tip}
			</span>
		</span>
	);
}

function formatMetric(unit: string, value: number | null) {
	if (value == null) return "—";
	if (unit === "duration") return formatDuration(value);
	if (unit === "percent") return formatPercent(value);
	if (unit === "count") return formatCount(value);
	if (unit === "rating") return formatDecimal(value);
	return formatDecimal(value);
}

function ChartTip({
	active,
	payload,
	label,
	unit,
}: {
	active?: boolean;
	payload?: Array<{ value?: number | null; name?: string }>;
	label?: string;
	unit: string;
}) {
	if (!active) return null;
	const row = payload?.find((item) => item.value != null) ?? payload?.[0];
	const value = row?.value;
	return (
		<div className="rounded-lg bg-[#111827] px-3 py-2 text-[12px] text-white shadow-lg">
			<div>{label ? formatPretty(String(label)) : "Date"}</div>
			<div className="mt-0.5">
				{value == null || Number.isNaN(Number(value)) ? "No data" : formatMetric(unit, Number(value))}
			</div>
		</div>
	);
}

function Sparkline({ series }: { series: Array<{ date: string; value: number | null }> }) {
	const id = useId().replace(/:/g, "");
	const data = series.map((point) => ({ ...point, value: point.value ?? 0 }));
	const empty = series.every((point) => point.value == null);
	return (
		<div className="mt-auto h-14">
			<ResponsiveContainer width="100%" height="100%">
				<AreaChart data={empty ? series.map((point) => ({ ...point, value: 0 })) : data}>
					<defs>
						<linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
							<stop offset="0%" stopColor="var(--accent)" stopOpacity={0.16} />
							<stop offset="100%" stopColor="var(--accent)" stopOpacity={0.03} />
						</linearGradient>
					</defs>
					<Area
						type="monotone"
						dataKey="value"
						stroke="var(--accent)"
						strokeOpacity={empty ? 0.35 : 1}
						fill={`url(#${id})`}
						strokeWidth={1.5}
						dot={false}
						isAnimationActive={false}
					/>
				</AreaChart>
			</ResponsiveContainer>
		</div>
	);
}

function LoadState({
	loading,
	error,
	onRetry,
	height = "h-36",
	children,
}: {
	loading: boolean;
	error: Error | null;
	onRetry: () => void;
	height?: string;
	children: ReactNode;
}) {
	if (loading) return <WidgetSkeleton className={height} />;
	if (error) {
		return (
			<Card>
				<p className="text-sm text-[#6B7280]">{error.message}</p>
				<button type="button" className="mt-2 text-[13px] text-[#1F93FF]" onClick={onRetry}>
					Try again
				</button>
			</Card>
		);
	}
	return children;
}

export function KpiCard({ metric }: { metric: string }) {
	const definition = metricByKey(metric);
	const state = useSnapshot(metric);
	const slice = state.snapshot ? metricSeries(state.snapshot, metric) : null;
	return (
		<LoadState loading={state.isLoading} error={state.error} onRetry={state.refetch} height="h-[168px]">
			<Card>
				<div className="flex items-start justify-between gap-2">
					<Title tip={definition?.tooltip ?? ""}>{definition?.label}</Title>
					<Delta deltaPct={slice?.deltaPct ?? null} lowerIsBetter={definition?.lowerIsBetter ?? false} />
				</div>
				<p className="mt-3 text-[28px] font-semibold leading-none tracking-tight">
					{formatMetric(definition?.unit ?? "number", slice?.value ?? null)}
				</p>
				<Sparkline series={slice?.series ?? []} />
			</Card>
		</LoadState>
	);
}

export function AiChart() {
	const definition = metricByKey("ai_automated");
	const state = useSnapshot("ai-automation");
	const ai = state.snapshot?.ai;
	return (
		<LoadState loading={state.isLoading} error={state.error} onRetry={state.refetch} height="h-72">
			<Card>
				<div className="flex items-start justify-between gap-3">
					<Title tip={definition?.tooltip ?? ""}>{definition?.label}</Title>
					<div className="text-right">
						<p className="text-[28px] font-semibold leading-none">{formatPercent(ai?.value ?? null, 0)}</p>
						<Delta deltaPct={ai?.deltaPct ?? null} lowerIsBetter={false} />
					</div>
				</div>
				<div className="mt-4 h-52">
					<ResponsiveContainer width="100%" height="100%">
						<LineChart data={ai?.series ?? []}>
							<XAxis dataKey="date" tickFormatter={(value) => formatPretty(String(value)).replace(/, \d{4}$/, "")} tick={{ fontSize: 11, fill: "var(--color-zinc-500)" }} axisLine={false} tickLine={false} />
							<YAxis domain={[0, 1]} tickFormatter={(value) => `${Math.round(Number(value) * 100)}%`} tick={{ fontSize: 11, fill: "var(--color-zinc-500)" }} axisLine={false} tickLine={false} width={36} />
							<Tooltip content={<ChartTip unit="percent" />} />
							<Line type="monotone" dataKey="automated" name="Automated" stroke="var(--accent)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
							<Line type="monotone" dataKey="manual" name="Manual" stroke="var(--color-zinc-300)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
						</LineChart>
					</ResponsiveContainer>
				</div>
				<div className="mt-2 flex gap-4 text-[12px] text-[#6B7280]">
					<span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[var(--accent)]" /> Automated</span>
					<span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-zinc-300" /> Manual</span>
				</div>
			</Card>
		</LoadState>
	);
}

export function CsatDonut() {
	const definition = metricByKey("csat");
	const state = useSnapshot("csat");
	const csat = state.snapshot?.csat;
	const total = csat?.total ?? 0;
	const slices = [1, 2, 3, 4, 5].map((star) => ({
		name: `${star} star`,
		star,
		count: csat?.counts[String(star) as "1"] ?? 0,
	}));
	const data = total === 0 ? [{ name: "Empty", count: 1, star: 0 }] : slices;
	return (
		<LoadState loading={state.isLoading} error={state.error} onRetry={state.refetch} height="h-72">
			<Card>
				<Title tip={definition?.tooltip ?? ""}>{definition?.label}</Title>
				<div className="mt-2 grid flex-1 grid-cols-[160px_1fr] items-center gap-2">
					<div className="relative h-40">
						<ResponsiveContainer width="100%" height="100%">
							<PieChart>
								<Pie data={data} dataKey="count" innerRadius={48} outerRadius={68} stroke="none" isAnimationActive={false}>
									{data.map((slice) => (
										<Cell key={slice.name} fill={slice.star === 0 ? "var(--color-zinc-200)" : STAR_COLORS[slice.star - 1]} />
									))}
								</Pie>
							</PieChart>
						</ResponsiveContainer>
						<div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
							<span className="text-xl font-semibold">{formatDecimal(csat?.average ?? null)}</span>
							<span className="text-[11px] text-[#6B7280]">{formatPercent(csat?.positivePct ?? null, 0)} 4–5</span>
						</div>
					</div>
					<ul className="space-y-1 text-[12px] text-[#52525B]">
						{slices.map((slice) => (
							<li key={slice.star} className="flex items-center justify-between gap-2">
								<span className="inline-flex items-center gap-1.5">
									<i className="h-2 w-2 rounded-full" style={{ background: STAR_COLORS[slice.star - 1] }} />
									{slice.star} star
								</span>
								<span>
									{slice.count} · {total ? formatPercent(slice.count / total, 0) : "0%"}
								</span>
							</li>
						))}
					</ul>
				</div>
			</Card>
		</LoadState>
	);
}

export function CsatTimeseries() {
	const definition = metricByKey("csat_positive");
	const state = useSnapshot("csat-timeseries");
	const series = state.snapshot?.csatSeries;
	return (
		<LoadState loading={state.isLoading} error={state.error} onRetry={state.refetch} height="h-64">
			<Card>
				<div className="flex items-start justify-between">
					<Title tip={definition?.tooltip ?? ""}>{definition?.label}</Title>
					<p className="text-[28px] font-semibold leading-none">{formatPercent(series?.score ?? null, 0)}</p>
				</div>
				<div className="mt-4 h-48">
					<ResponsiveContainer width="100%" height="100%">
						<LineChart data={series?.series ?? []}>
							<XAxis dataKey="date" tickFormatter={(value) => formatPretty(String(value)).replace(/, \d{4}$/, "")} tick={{ fontSize: 11, fill: "var(--color-zinc-500)" }} axisLine={false} tickLine={false} />
							<YAxis domain={[0, 1]} tickFormatter={(value) => `${Math.round(Number(value) * 100)}%`} tick={{ fontSize: 11, fill: "var(--color-zinc-500)" }} axisLine={false} tickLine={false} width={36} />
							<Tooltip content={<ChartTip unit="percent" />} />
							<Line type="monotone" dataKey="value" stroke="var(--accent)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
						</LineChart>
					</ResponsiveContainer>
				</div>
			</Card>
		</LoadState>
	);
}

export function SectionHeading({ title, description }: { title: string; description?: string }) {
	return (
		<div className="flex h-full items-center gap-2">
			<span className="h-4 w-1 rounded-full bg-foreground" />
			<div>
				<h2 className="text-sm font-semibold">{title}</h2>
				{description ? <p className="text-[12px] text-[#6B7280]">{description}</p> : null}
			</div>
		</div>
	);
}

export function StatCard({ metric }: { metric: string }) {
	const definition = metricByKey(metric);
	const state = useSnapshot(metric);
	const slice = state.snapshot ? metricSeries(state.snapshot, metric) : null;
	return (
		<LoadState loading={state.isLoading} error={state.error} onRetry={state.refetch} height="h-28">
			<Card>
				<Title tip={definition?.tooltip ?? ""}>{definition?.label}</Title>
				<div className="mt-3 flex items-end justify-between">
					<p className="text-[28px] font-semibold leading-none">{formatMetric(definition?.unit ?? "count", slice?.value ?? null)}</p>
					<Delta deltaPct={slice?.deltaPct ?? null} lowerIsBetter={definition?.lowerIsBetter ?? false} />
				</div>
			</Card>
		</LoadState>
	);
}

const BOARDS = {
	topCsat: { title: "Top CSAT", unit: "rating", tip: "Highest average CSAT. An agent needs at least 5 ratings in the period." },
	fastestResponse: { title: "Fastest response", unit: "duration", tip: "Lowest median first response time. An agent needs at least 5 replies in the period." },
	bestOneTouch: { title: "Best one-touch rate", unit: "percent", tip: "Highest share of one-reply resolutions. An agent needs at least 5 resolved conversations." },
	fastestResolution: { title: "Fastest resolution", unit: "duration", tip: "Lowest median resolution time. An agent needs at least 5 resolved conversations." },
} as const;

export function LeaderCard({ board }: { board: keyof typeof BOARDS }) {
	const meta = BOARDS[board];
	const state = useSnapshot("leaderboard");
	const rows = state.snapshot?.leaderboard[board] ?? [];
	return (
		<LoadState loading={state.isLoading} error={state.error} onRetry={state.refetch} height="h-64">
			<Card>
				<div className="flex items-center gap-2">
					<Trophy className="h-4 w-4 text-amber-500" aria-hidden />
					<Title tip={meta.tip}>{meta.title}</Title>
				</div>
				{rows.length === 0 ? (
					<div className="mt-4">
						<p className="text-sm font-medium">No rankings yet</p>
						<p className="mt-1 text-[12px] leading-5 text-[#6B7280]">
							Agents appear here once there is enough data for this period
						</p>
						<div className="mt-4 space-y-3">
							{[0, 1, 2].map((row) => (
								<div key={row} className="flex items-center gap-3">
									<div className="h-8 w-8 rounded-full bg-[#E5E7EB]" />
									<div className="h-2 flex-1 rounded-full bg-[#E5E7EB]" />
								</div>
							))}
						</div>
					</div>
				) : (
					<ol className="mt-4 space-y-3">
						{rows.map((row) => (
							<li key={row.id} className="flex items-center gap-3">
								<span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3F4F6] text-[12px] font-semibold">
									{row.name.slice(0, 1).toUpperCase()}
								</span>
								<span className="min-w-0 flex-1 truncate text-sm">{row.name}</span>
								<span className="text-[13px] font-medium">{formatMetric(meta.unit, row.value)}</span>
							</li>
						))}
					</ol>
				)}
			</Card>
		</LoadState>
	);
}

const COLUMNS: { key: keyof AgentPerformanceRow; label: string; align?: "right" }[] = [
	{ key: "name", label: "Agent" },
	{ key: "resolved", label: "Resolved tickets", align: "right" },
	{ key: "resolvedPct", label: "Resolved tickets %", align: "right" },
	{ key: "avgCsat", label: "Average CSAT", align: "right" },
	{ key: "ticketsReplied", label: "Tickets replied", align: "right" },
	{ key: "messagesSent", label: "Messages sent", align: "right" },
	{ key: "messagesReceived", label: "Messages received", align: "right" },
	{ key: "firstResponseMs", label: "First response time", align: "right" },
	{ key: "avgResponseMs", label: "Average response time", align: "right" },
	{ key: "resolutionMs", label: "Resolution time", align: "right" },
	{ key: "oneTouch", label: "One touch tickets", align: "right" },
];

function cell(row: AgentPerformanceRow, key: keyof AgentPerformanceRow) {
	const value = row[key];
	if (key === "name") return row.name;
	if (key === "resolvedPct") return formatPercent(row.resolvedPct);
	if (key === "avgCsat") return formatDecimal(row.avgCsat);
	if (key === "firstResponseMs" || key === "avgResponseMs" || key === "resolutionMs") {
		return formatDuration(typeof value === "number" ? value : null);
	}
	return formatCount(typeof value === "number" ? value : null);
}

export function AgentTable() {
	const state = useSnapshot("agent-performance");
	const [sort, setSort] = useState<{ key: keyof AgentPerformanceRow; dir: "asc" | "desc" }>({
		key: "resolved",
		dir: "desc",
	});
	const rows = [...(state.snapshot?.agents ?? [])].sort((a, b) => {
		const left = a[sort.key];
		const right = b[sort.key];
		const result =
			typeof left === "string" || typeof right === "string"
				? String(left ?? "").localeCompare(String(right ?? ""))
				: (Number(left) || 0) - (Number(right) || 0);
		return sort.dir === "asc" ? result : -result;
	});
	return (
		<LoadState loading={state.isLoading} error={state.error} onRetry={state.refetch} height="h-64">
			<Card className="overflow-hidden p-0">
				<div className="overflow-x-auto">
					<table className="min-w-[1100px] w-full text-left text-[13px]">
						<thead className="text-[12px] text-[#6B7280]">
							<tr>
								{COLUMNS.map((column) => (
									<th key={column.key} className={`px-3 py-3 font-medium ${column.align === "right" ? "text-right" : ""}`}>
										<button
											type="button"
											className="hover:text-[#111827]"
											onClick={() =>
												setSort((current) => ({
													key: column.key,
													dir: current.key === column.key && current.dir === "desc" ? "asc" : "desc",
												}))
											}>
											{column.label}
										</button>
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{rows.length === 0 ? (
								<tr>
									<td colSpan={COLUMNS.length} className="px-3 py-8 text-[#6B7280]">
										No agent activity in this period.
									</td>
								</tr>
							) : (
								rows.map((row) => (
									<tr key={row.id} className="border-t border-[#F3F4F6]">
										{COLUMNS.map((column) => (
											<td key={column.key} className={`px-3 py-2.5 ${column.align === "right" ? "text-right" : ""}`}>
												{column.key === "name" ? (
													<span className="inline-flex items-center gap-2">
														<span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F3F4F6] text-[11px] font-semibold">
															{row.name.slice(0, 1).toUpperCase()}
														</span>
														{row.name}
													</span>
												) : (
													cell(row, column.key)
												)}
											</td>
										))}
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
			</Card>
		</LoadState>
	);
}

export function ChartWidget({ widget }: { widget: DashboardWidget }) {
	const key = widget.metric || "total_conversations";
	const definition = metricByKey(key);
	const state = useSnapshot(key);
	const slice = state.snapshot ? metricSeries(state.snapshot, key) : null;
	const chart = widget.chartType || "number";
	return (
		<LoadState loading={state.isLoading} error={state.error} onRetry={state.refetch} height="h-full">
			<Card color={widget.color}>
				<div className="flex items-start justify-between gap-2">
					<Title tip={definition?.tooltip ?? ""}>{definition?.label ?? "Chart"}</Title>
					{chart === "number" ? null : (
						<Delta deltaPct={slice?.deltaPct ?? null} lowerIsBetter={definition?.lowerIsBetter ?? false} />
					)}
				</div>
				{chart === "number" ? (
					<p className="mt-4 text-[32px] font-semibold">{formatMetric(definition?.unit ?? "number", slice?.value ?? null)}</p>
				) : null}
				{chart === "line" || chart === "bar" ? (
					<div className="mt-3 min-h-32 flex-1">
						<ResponsiveContainer width="100%" height="100%">
							{chart === "line" ? (
								<LineChart data={slice?.series ?? []}>
									<XAxis dataKey="date" hide />
									<Tooltip content={<ChartTip unit={definition?.unit ?? "number"} />} />
									<Line type="monotone" dataKey="value" stroke={widget.color || "var(--accent)"} strokeWidth={2} dot={false} isAnimationActive={false} />
								</LineChart>
							) : (
								<BarChart data={slice?.series ?? []}>
									<XAxis dataKey="date" hide />
									<Tooltip content={<ChartTip unit={definition?.unit ?? "number"} />} />
									<Bar dataKey="value" fill={widget.color || "var(--accent)"} radius={4} isAnimationActive={false} />
								</BarChart>
							)}
						</ResponsiveContainer>
					</div>
				) : null}
				{chart === "donut" ? (
					<div className="relative mt-2 h-36">
						<ResponsiveContainer width="100%" height="100%">
							<PieChart>
								<Pie
									data={[{ name: "Value", value: slice?.value ?? 0 }, { name: "Rest", value: Math.max(0, 1 - (slice?.value ?? 0)) }]}
									dataKey="value"
									innerRadius={42}
									outerRadius={60}
									stroke="none"
									isAnimationActive={false}>
									<Cell fill={widget.color || "var(--accent)"} />
									<Cell fill="var(--color-zinc-200)" />
								</Pie>
							</PieChart>
						</ResponsiveContainer>
						<div className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg font-semibold">
							{formatMetric(definition?.unit ?? "number", slice?.value ?? null)}
						</div>
					</div>
				) : null}
				{chart === "table" ? (
					<div className="mt-3 max-h-48 overflow-auto text-[12px]">
						{(slice?.series ?? []).map((point) => (
							<div key={point.date} className="flex justify-between border-t border-[#F3F4F6] py-1">
								<span>{formatPretty(point.date)}</span>
								<span>{formatMetric(definition?.unit ?? "number", point.value)}</span>
							</div>
						))}
					</div>
				) : null}
			</Card>
		</LoadState>
	);
}

export function LayoutBlock({ widget }: { widget: DashboardWidget }) {
	if (widget.type === "section") {
		return <SectionHeading title={widget.title || "Section"} description={widget.description} />;
	}
	if (widget.type === "text") {
		const size = widget.size === "lg" ? "text-xl" : widget.size === "sm" ? "text-xs" : "text-sm";
		const weight = widget.weight === "bold" ? "font-bold" : widget.weight === "medium" ? "font-medium" : "font-normal";
		return <p className={`${size} ${weight}`} style={{ color: widget.color || "var(--foreground)" }}>{widget.text || "Text"}</p>;
	}
	if (widget.type === "banner") {
		return (
			<div className="flex h-full items-center rounded-xl px-4 text-sm" style={{ background: widget.color || "var(--foreground)", color: widget.color ? "#fff" : "var(--background)" }}>
				{widget.message || "Banner"}
			</div>
		);
	}
	if (widget.type === "divider") return <div className="h-px w-full self-center bg-[#E5E7EB]" />;
	if (widget.type === "spacer") return <div className="h-full" />;
	if (widget.type === "group") {
		return (
			<div className={`h-full rounded-xl p-3 ${widget.variant === "plain" ? "" : "bg-white shadow-[var(--hd-shadow)]"}`}>
				<p className="text-[12px] font-medium text-[#6B7280]">{widget.title || "Group"}</p>
			</div>
		);
	}
	return null;
}

export function WidgetView({ widget }: { widget: DashboardWidget }) {
	if (widget.type === "kpi" && widget.metric) return <KpiCard metric={widget.metric} />;
	if (widget.type === "ai-automation") return <AiChart />;
	if (widget.type === "csat") return <CsatDonut />;
	if (widget.type === "csat-timeseries") return <CsatTimeseries />;
	if (widget.type === "stat" && widget.metric) return <StatCard metric={widget.metric} />;
	if (widget.type === "leaderboard" && widget.board) return <LeaderCard board={widget.board} />;
	if (widget.type === "agent-performance") return <AgentTable />;
	if (widget.type === "chart") return <ChartWidget widget={widget} />;
	return <LayoutBlock widget={widget} />;
}

export function metricOptions() {
	return METRICS;
}
