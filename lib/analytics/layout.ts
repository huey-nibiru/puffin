export type ChartType = "number" | "line" | "bar" | "donut" | "table";

export type WidgetType =
	| "kpi"
	| "ai-automation"
	| "csat"
	| "csat-timeseries"
	| "section"
	| "stat"
	| "leaderboard"
	| "agent-performance"
	| "chart"
	| "group"
	| "text"
	| "banner"
	| "divider"
	| "spacer";

export type DashboardWidget = {
	id: string;
	type: WidgetType;
	metric?: string;
	chartType?: ChartType;
	title?: string;
	description?: string;
	text?: string;
	size?: "sm" | "md" | "lg";
	weight?: "regular" | "medium" | "bold";
	color?: string;
	message?: string;
	variant?: "card" | "plain";
	board?: "topCsat" | "fastestResponse" | "bestOneTouch" | "fastestResolution";
	x: number;
	y: number;
	w: number;
	h: number;
};

function widget(
	partial: Omit<DashboardWidget, "x" | "y" | "w" | "h"> & Partial<Pick<DashboardWidget, "x" | "y" | "w" | "h">>,
	x: number,
	y: number,
	w: number,
	h: number,
): DashboardWidget {
	return { x, y, w, h, ...partial };
}

export const DEFAULT_HOME_LAYOUT: DashboardWidget[] = [
	widget({ id: "kpi-frt", type: "kpi", metric: "median_first_response" }, 0, 0, 2, 7),
	widget({ id: "kpi-res", type: "kpi", metric: "median_resolution" }, 2, 0, 2, 7),
	widget({ id: "kpi-mpt", type: "kpi", metric: "messages_per_ticket" }, 4, 0, 2, 7),
	widget({ id: "kpi-esc", type: "kpi", metric: "escalation_rate" }, 6, 0, 3, 7),
	widget({ id: "kpi-otr", type: "kpi", metric: "one_touch" }, 9, 0, 3, 7),
	widget({ id: "ai", type: "ai-automation" }, 0, 7, 7, 10),
	widget({ id: "csat", type: "csat" }, 7, 7, 5, 10),
	widget({ id: "csat-time", type: "csat-timeseries" }, 0, 17, 12, 9),
	widget({ id: "vol-title", type: "section", title: "Support volume" }, 0, 26, 12, 2),
	widget({ id: "vol-total", type: "stat", metric: "total_conversations", title: "Total conversations" }, 0, 28, 3, 5),
	widget({ id: "vol-backlog", type: "stat", metric: "backlog", title: "Backlog" }, 3, 28, 3, 5),
	widget({ id: "vol-closed", type: "stat", metric: "closed", title: "Closed" }, 6, 28, 3, 5),
	widget({ id: "vol-messaged", type: "stat", metric: "unique_messaged", title: "Unique conversations messaged" }, 9, 28, 3, 5),
	widget({ id: "board-title", type: "section", title: "Leaderboard" }, 0, 33, 12, 2),
	widget({ id: "board-csat", type: "leaderboard", board: "topCsat", title: "Top CSAT" }, 0, 35, 3, 9),
	widget({ id: "board-frt", type: "leaderboard", board: "fastestResponse", title: "Fastest response" }, 3, 35, 3, 9),
	widget({ id: "board-touch", type: "leaderboard", board: "bestOneTouch", title: "Best one-touch rate" }, 6, 35, 3, 9),
	widget({ id: "board-res", type: "leaderboard", board: "fastestResolution", title: "Fastest resolution" }, 9, 35, 3, 9),
	widget({ id: "agents-title", type: "section", title: "Agent performance" }, 0, 44, 12, 2),
	widget({ id: "agents", type: "agent-performance" }, 0, 46, 12, 12),
];

export function isDefaultLayout(widgets: DashboardWidget[]): boolean {
	return JSON.stringify(widgets) === JSON.stringify(DEFAULT_HOME_LAYOUT);
}

const TYPES = new Set<WidgetType>([
	"kpi",
	"ai-automation",
	"csat",
	"csat-timeseries",
	"section",
	"stat",
	"leaderboard",
	"agent-performance",
	"chart",
	"group",
	"text",
	"banner",
	"divider",
	"spacer",
]);

export function parseLayout(value: unknown): DashboardWidget[] | null {
	if (!Array.isArray(value) || value.length > 80) return null;
	const widgets: DashboardWidget[] = [];
	for (const item of value) {
		if (!item || typeof item !== "object") return null;
		const row = item as Partial<DashboardWidget>;
		if (typeof row.id !== "string" || !row.id || row.id.length > 80) return null;
		if (!row.type || !TYPES.has(row.type)) return null;
		const x = Number(row.x);
		const y = Number(row.y);
		const w = Number(row.w);
		const h = Number(row.h);
		if (![x, y, w, h].every((n) => Number.isInteger(n) && n >= 0 && n <= 200)) return null;
		if (w < 1 || h < 1 || x > 11) return null;
		widgets.push({
			id: row.id,
			type: row.type,
			metric: typeof row.metric === "string" ? row.metric.slice(0, 80) : undefined,
			chartType:
				row.chartType === "number" ||
				row.chartType === "line" ||
				row.chartType === "bar" ||
				row.chartType === "donut" ||
				row.chartType === "table"
					? row.chartType
					: undefined,
			title: typeof row.title === "string" ? row.title.slice(0, 160) : undefined,
			description: typeof row.description === "string" ? row.description.slice(0, 400) : undefined,
			text: typeof row.text === "string" ? row.text.slice(0, 2000) : undefined,
			size: row.size === "sm" || row.size === "md" || row.size === "lg" ? row.size : undefined,
			weight:
				row.weight === "regular" || row.weight === "medium" || row.weight === "bold"
					? row.weight
					: undefined,
			color: typeof row.color === "string" ? row.color.slice(0, 32) : undefined,
			message: typeof row.message === "string" ? row.message.slice(0, 400) : undefined,
			variant: row.variant === "card" || row.variant === "plain" ? row.variant : undefined,
			board:
				row.board === "topCsat" ||
				row.board === "fastestResponse" ||
				row.board === "bestOneTouch" ||
				row.board === "fastestResolution"
					? row.board
					: undefined,
			x,
			y,
			w: Math.min(12, w),
			h,
		});
	}
	return widgets;
}
