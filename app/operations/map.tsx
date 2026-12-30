"use client";

import { useMemo } from "react";
import { projectLatLng, US_MERC } from "@/lib/operations/map-data";
import type { OpsConfig, OpsPo, OpsSupplier } from "@/lib/operations/types";

const STATUS_RANK: Record<string, number> = {
	shipped: 0,
	confirmed: 1,
	sent: 2,
	approved: 3,
	draft: 3,
	received: 4,
};

const STATUS_COLOR: Record<string, string> = {
	draft: "#a3a39e",
	approved: "#a3a39e",
	sent: "#2563eb",
	confirmed: "#2563eb",
	shipped: "#f5cf00",
	received: "#16a34a",
};

export function OperationsMap({
	sups,
	pos,
	cfg,
}: {
	sups: Record<string, OpsSupplier>;
	pos: Record<string, OpsPo>;
	cfg: OpsConfig;
}) {
	const drawing = useMemo(() => {
		const map = US_MERC;
		const width = map.width || 960;
		const height = map.height || 600;
		const viewBox = [0, 0, width, height];
		const scale = viewBox[2] / 960;
		const hasShip = cfg.lat !== "" && cfg.lng !== "";
		const dest = hasShip
			? projectLatLng(+cfg.lat, +cfg.lng)
			: ([width / 2, height / 2] as [number, number]);
		const open: Record<string, OpsPo[]> = {};
		for (const po of Object.values(pos).sort(
			(a, b) => (b.created || 0) - (a.created || 0),
		)) {
			if (po.status === "cancelled") continue;
			(open[po.sup] ??= []).push(po);
		}
		return { map, width, height, viewBox, scale, hasShip, dest, open };
	}, [cfg.lat, cfg.lng, pos]);

	const { map, height, viewBox, scale, hasShip, dest, open } = drawing;

	return (
		<svg
			id="map"
			role="img"
			aria-label="Map of vendor locations and shipments to your location"
			viewBox={viewBox.join(" ")}>
			{Object.values(map.paths || {}).map((path, index) => (
				<path
					key={index}
					className="st"
					style={{ strokeWidth: 0.8 * scale }}
					d={path.path}
				/>
			))}
			{Object.entries(sups).map(([sid, supplier]) => {
				if (
					supplier.lat == null ||
					supplier.lng == null ||
					supplier.lat === "" ||
					supplier.lng === ""
				) {
					return null;
				}
				const [x, y] = projectLatLng(+supplier.lat, +supplier.lng);
				const rows = open[sid] || [];
				const best = rows
					.map((po) => po.status)
					.sort(
						(a, b) => (STATUS_RANK[a] ?? 9) - (STATUS_RANK[b] ?? 9),
					)[0];
				const color = STATUS_COLOR[best] || "#a3a39e";
				const mx = (x + dest[0]) / 2;
				const my =
					Math.min(y, dest[1]) - Math.hypot(dest[0] - x, dest[1] - y) * 0.25;
				const d = `M${x},${y} Q${mx},${my} ${dest[0]},${dest[1]}`;
				const lbs = rows
					.filter((po) => po.status !== "received")
					.reduce(
						(sum, po) =>
							sum + po.lines.reduce((inner, line) => inner + line.lbs, 0),
						0,
					);
				const radius = (5 + Math.min(9, Math.sqrt(lbs) / 6)) * scale;
				const right = x < viewBox[0] + viewBox[2] * 0.68;
				return (
					<g key={sid}>
						{hasShip && best && !["draft", "approved"].includes(best) ? (
							<path
								className={`route ${best === "shipped" ? "flow" : ""}`}
								d={d}
								stroke={color}
								style={{ strokeWidth: 2.2 * scale }}
								strokeDasharray={
									best === "shipped" ? undefined : `${4 * scale} ${4 * scale}`
								}
							/>
						) : null}
						{rows
							.filter((po) => hasShip && po.status === "shipped")
							.map((po) => {
								const ship = po.ship || {};
								const t0 = Date.parse(ship.shipDate || "");
								const t1 = Date.parse(ship.eta || "");
								let fraction = 0.5;
								if (t0 && t1 && t1 > t0) {
									fraction = Math.min(
										0.97,
										Math.max(0.03, (Date.now() - t0) / (t1 - t0)),
									);
								}
								const qx =
									(1 - fraction) * (1 - fraction) * x +
									2 * (1 - fraction) * fraction * mx +
									fraction * fraction * dest[0];
								const qy =
									(1 - fraction) * (1 - fraction) * y +
									2 * (1 - fraction) * fraction * my +
									fraction * fraction * dest[1];
								return (
									<circle
										key={po.num}
										cx={qx}
										cy={qy}
										r={6 * scale}
										fill="#f5cf00"
										stroke="var(--ink)"
										strokeWidth={2 * scale}>
										<title>
											{po.num} in transit, about {Math.round(fraction * 100)}% of
											the way
										</title>
									</circle>
								);
							})}
						<circle
							cx={x}
							cy={y}
							r={radius}
							fill={color}
							stroke="var(--panel)"
							strokeWidth={1.5 * scale}>
							<title>
								{supplier.name}, {supplier.city}
							</title>
						</circle>
						<text
							x={x + (right ? radius + 4 * scale : -radius - 4 * scale)}
							y={y + 4 * scale}
							textAnchor={right ? "start" : "end"}
							fontSize={11.5 * scale}
							fill="var(--ink2)"
							paintOrder="stroke"
							stroke="var(--map)"
							strokeWidth={3.5 * scale}>
							{supplier.name}
						</text>
					</g>
				);
			})}
			{hasShip ? (
				<g>
					<circle
						cx={dest[0]}
						cy={dest[1]}
						r={11 * scale}
						fill="none"
						stroke="var(--ink)"
						strokeWidth={2 * scale}
					/>
					<circle
						cx={dest[0]}
						cy={dest[1]}
						r={6 * scale}
						fill="var(--y)"
						stroke="var(--ink)"
						strokeWidth={1.5 * scale}
					/>
					<text
						x={dest[0] + 14 * scale}
						y={dest[1] + 22 * scale}
						fontSize={13 * scale}
						fontWeight={600}
						fill="var(--ink)"
						paintOrder="stroke"
						stroke="var(--map)"
						strokeWidth={3.5 * scale}>
						{cfg.shipName || "Ship-to"}
					</text>
				</g>
			) : null}
			{map.paths ? null : (
				<text x="20" y={height - 20} fill="var(--mute)" fontSize="14">
					State outlines could not load, positions are approximate.
				</text>
			)}
		</svg>
	);
}
