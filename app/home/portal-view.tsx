"use client";

import { animate } from "animejs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { removeStore } from "@/app/settings/store/actions";
import { BC_DESK_PATH } from "@/lib/desk-path";
import type { PortalData, PortalNotice } from "@/lib/portal";

type SectionId = "bc" | "bb" | "operations";
type PanelId = SectionId | "store";

type StatusRow = { label: string; value: string };

const SECTIONS: {
	id: SectionId;
	name: string;
	sub: string;
	title: string;
	desc: string;
	href: string;
	openLabel: string;
}[] = [
	{
		id: "bc",
		name: "B-C",
		sub: "Customers",
		title: "B-C ticket desk",
		desc: "Support inbox, Shopify orders, and customer messages.",
		href: BC_DESK_PATH,
		openLabel: "Open B-C desk",
	},
	{
		id: "operations",
		name: "OPS",
		sub: "Fulfillment",
		title: "Operations",
		desc: "Inventory, batch planning, purchase orders, and shipments.",
		href: "/operations",
		openLabel: "Open Operations",
	},
	{
		id: "bb",
		name: "B-B",
		sub: "Wholesale",
		title: "B-B wholesale",
		desc: "Account map, pipeline, shipments, and Shopify customer sync.",
		href: "/wholesale",
		openLabel: "Open B-B",
	},
];

const C = 250;
const R1 = 212;
const R0 = 118;
const GAP = 7;

function pt(r: number, a: number): [number, number] {
	return [
		C + r * Math.cos((a * Math.PI) / 180),
		C + r * Math.sin((a * Math.PI) / 180),
	];
}

function segmentPath(index: number): string {
	const a0 = -150 + index * 120 + GAP;
	const a1 = -30 + index * 120 - GAP;
	const [x0, y0] = pt(R1, a0);
	const [x1, y1] = pt(R1, a1);
	const [x2, y2] = pt(R0, a1);
	const [x3, y3] = pt(R0, a0);
	return `M${x0} ${y0}A${R1} ${R1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${R0} ${R0} 0 0 0 ${x3} ${y3}Z`;
}

function formatCount(value: number): string {
	return String(value);
}

function prefersReducedMotion(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function storeHref(
	shopDomain: string | null,
	shopConnected: boolean,
): string | null {
	if (shopConnected && shopDomain) return `https://${shopDomain}`;
	return null;
}

function connectHref(shopDomain: string | null, next?: string): string {
	const params = new URLSearchParams();
	if (shopDomain) params.set("shop", shopDomain);
	if (next) params.set("next", next);
	const query = params.toString();
	return query ? `/api/shopify/install?${query}` : "/api/shopify/install";
}

function inboxValue(data: PortalData): string {
	return data.gmailConnected
		? (data.inboxLabel ?? "Connected")
		: "Not connected";
}

function bcRows(data: PortalData): StatusRow[] {
	if (!data.shopConnected || !data.bc) {
		return [
			{ label: "Shopify store", value: "Not connected" },
			{ label: "Inbox", value: inboxValue(data) },
		];
	}
	return [
		{ label: "Open tickets", value: formatCount(data.bc.open) },
		{ label: "Unassigned", value: formatCount(data.bc.unassigned) },
		{ label: "Assigned to me", value: formatCount(data.bc.assignedToMe) },
		{ label: "Pending", value: formatCount(data.bc.pending) },
		{
			label: "Pending approvals",
			value: formatCount(data.bc.pendingApprovals),
		},
		{ label: "Shopify store", value: "Connected" },
		{ label: "Inbox", value: inboxValue(data) },
	];
}

function bbRows(data: PortalData): StatusRow[] {
	if (!data.bb) return [];
	return [
		{ label: "Wholesale accounts", value: formatCount(data.bb.accounts) },
		{ label: "Closest to closing", value: formatCount(data.bb.warm) },
		{
			label: "Monthly goal",
			value: `${formatCount(data.bb.monthWins)}/${formatCount(data.bb.goal)} · ${data.bb.goalLabel}`,
		},
		{ label: "Reply owed", value: formatCount(data.bb.replyOwed) },
		{ label: "Follow-ups due", value: formatCount(data.bb.followUps) },
		{ label: "On the road", value: formatCount(data.bb.onRoad) },
		{ label: "Delayed shipments", value: formatCount(data.bb.delayed) },
		{
			label: "Shopify store",
			value: data.shopConnected ? "Connected" : "Not connected",
		},
		{ label: "Inbox", value: inboxValue(data) },
	];
}

function opsRows(data: PortalData): StatusRow[] {
	if (!data.operations) return [];
	return [
		{ label: "Items tracked", value: formatCount(data.operations.items) },
		{ label: "Out of stock", value: formatCount(data.operations.outOfStock) },
		{
			label: "Short for plan",
			value: formatCount(data.operations.shortForPlan),
		},
		{
			label: "Waiting for sign-off",
			value: formatCount(data.operations.needSignOff),
		},
		{
			label: "Ready to email",
			value: formatCount(data.operations.readyToSend),
		},
		{
			label: "Open purchase orders",
			value: formatCount(data.operations.openPos),
		},
		{ label: "In transit", value: formatCount(data.operations.inTransit) },
		{
			label: "Shopify store",
			value: data.shopConnected ? "Connected" : "Not connected",
		},
		{ label: "Inbox", value: inboxValue(data) },
	];
}

function sectionNotices(
	data: PortalData,
	id: "bc" | "bb" | "operations",
): PortalNotice[] {
	if (id === "bb") return data.bb?.notices ?? [];
	if (id === "operations") return data.operations?.notices ?? [];
	return [];
}

export function PortalView({ data }: { data: PortalData }) {
	const router = useRouter();
	const [selected, setSelected] = useState<PanelId>("bc");
	const section = SECTIONS.find((item) => item.id === selected) ?? SECTIONS[0];
	const storeSelected = selected === "store";
	const storeUrl = storeHref(data.shopDomain, data.shopConnected);
	const canManageStore = data.desk.user.role === "Administrator";
	const [confirmDisconnect, setConfirmDisconnect] = useState(false);
	const [storePending, setStorePending] = useState(false);
	const [storeError, setStoreError] = useState<string | null>(null);
	const rows = useMemo(() => {
		if (section.id === "bc") return bcRows(data);
		if (section.id === "bb") return bbRows(data);
		return opsRows(data);
	}, [data, section.id]);
	const notices = useMemo(
		() => sectionNotices(data, section.id),
		[data, section.id],
	);
	const segmentRefs = useRef<Partial<Record<SectionId, SVGGElement | null>>>(
		{},
	);
	const breatheRef = useRef<ReturnType<typeof animate> | null>(null);
	const settleRef = useRef<ReturnType<typeof animate> | null>(null);
	const hoveredIdRef = useRef<SectionId | null>(null);

	useEffect(() => {
		return () => {
			breatheRef.current?.revert();
			settleRef.current?.revert();
		};
	}, []);

	function startBreathe(id: SectionId) {
		const el = segmentRefs.current[id];
		if (!el || prefersReducedMotion()) return;
		if (hoveredIdRef.current === id && breatheRef.current) return;
		stopBreathe();
		hoveredIdRef.current = id;
		settleRef.current?.pause();
		settleRef.current = null;
		breatheRef.current = animate(el, {
			scale: [1, 1.018],
			duration: 1100,
			ease: "inOutSine",
			loop: true,
			alternate: true,
		});
	}

	function stopBreathe() {
		const id = hoveredIdRef.current;
		const el = id ? segmentRefs.current[id] : null;
		breatheRef.current?.pause();
		breatheRef.current = null;
		hoveredIdRef.current = null;
		if (!el) return;
		settleRef.current = animate(el, {
			scale: 1,
			duration: 320,
			ease: "out(3)",
		});
	}

	function selectPanel(id: PanelId) {
		setSelected(id);
		setConfirmDisconnect(false);
		setStoreError(null);
	}

	function startConnect(next?: string) {
		window.location.assign(connectHref(data.shopDomain, next));
	}

	async function disconnectStore() {
		if (!data.desk.accountId) return;
		setStorePending(true);
		setStoreError(null);
		const result = await removeStore(data.desk.accountId);
		setStorePending(false);
		if (result.error) {
			setStoreError(result.error);
			return;
		}
		setConfirmDisconnect(false);
		router.refresh();
	}

	return (
		<main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 px-5 py-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(300px,420px)]">
			<section>
				<p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">
					{data.desk.user.role}
				</p>
				<h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
					Where do you want to work today?
				</h1>
				<p className="mt-3 max-w-xl text-base leading-7 text-zinc-600">
					Choose B-C, B-B, or Operations. B-C is the current ticket desk.
				</p>
				<svg
					className="mx-auto mt-6 block w-full max-w-[560px]"
					viewBox="0 0 500 500"
					role="group"
					aria-label="Business sections">
					<circle
						cx={C}
						cy={C}
						r={236}
						fill="none"
						stroke="var(--color-zinc-200)"
						strokeWidth={1.5}
						strokeDasharray="3 7"
						className="portal-ring"
					/>
					{SECTIONS.map((item, index) => {
						const mid = -90 + index * 120;
						const [tx, ty] = pt((R1 + R0) / 2, mid);
						const a1 = -30 + index * 120 - GAP;
						const [ax, ay] = pt((R1 + R0) / 2, a1 + GAP / 2 + 2.5);
						const on = item.id === selected;
						return (
							<g
								key={item.id}
								ref={(node) => {
									segmentRefs.current[item.id] = node;
								}}
								role="button"
								tabIndex={0}
								aria-pressed={on}
								aria-label={`${item.name} — ${item.sub}`}
								className="portal-segment cursor-pointer outline-none"
								onClick={() => selectPanel(item.id)}
								onMouseEnter={() => startBreathe(item.id)}
								onMouseLeave={stopBreathe}
								onKeyDown={(event) => {
									if (event.key === "Enter" || event.key === " ") {
										event.preventDefault();
										selectPanel(item.id);
									}
								}}>
								<path
									d={segmentPath(index)}
									fill={on ? "var(--selected)" : "var(--surface-muted)"}
									stroke={on ? "var(--foreground)" : "var(--color-zinc-300)"}
									strokeWidth={on ? 2.5 : 1.5}
								/>
								<circle
									cx={tx}
									cy={ty - 30}
									r={5}
									fill={
										item.id === "bc"
											? "var(--accent)"
											: item.id === "operations"
												? "var(--accent-rail)"
												: "var(--color-zinc-500)"
									}
								/>
								<text
									x={tx}
									y={ty + 4}
									textAnchor="middle"
									fill="var(--foreground)"
									fontSize={19}
									fontWeight={600}>
									{item.name}
								</text>
								<text
									x={tx}
									y={ty + 22}
									textAnchor="middle"
									fill="var(--color-zinc-500)"
									fontSize={12}>
									{item.sub}
								</text>
								<path
									d="M-7 -8L7 0L-7 8Z"
									fill="var(--color-zinc-400)"
									transform={`translate(${ax} ${ay}) rotate(${a1 + GAP / 2 + 2.5 + 90})`}
								/>
							</g>
						);
					})}
					<g
						role="button"
						tabIndex={0}
						aria-pressed={storeSelected}
						aria-label={
							data.shopConnected
								? `${data.desk.accountName} Shopify store`
								: "Connect a Shopify store"
						}
						className="cursor-pointer outline-none"
						onClick={() => selectPanel("store")}
						onKeyDown={(event) => {
							if (event.key === "Enter" || event.key === " ") {
								event.preventDefault();
								selectPanel("store");
							}
						}}>
						<circle
							cx={C}
							cy={C}
							r={86}
							fill="var(--foreground)"
							stroke={storeSelected ? "var(--accent)" : "none"}
							strokeWidth={storeSelected ? 3 : 0}
						/>
						<text
							x={C}
							y={C + 6}
							textAnchor="middle"
							fill="var(--background)"
							fontSize={16}
							fontWeight={700}>
							{data.shopConnected ? data.desk.accountName : "Connect Store"}
						</text>
					</g>
				</svg>
			</section>
			<aside
				className="rounded-[18px] bg-surface-muted p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04),0_8px_24px_rgba(48,40,80,0.06)]"
				aria-live="polite">
				{storeSelected ? (
					<>
						<h2 className="text-xl font-semibold tracking-tight">
							{data.desk.accountName}
						</h2>
						<p className="mt-2 text-sm leading-6 text-zinc-600">
							{data.shopConnected
								? "Connected Shopify store for this desk."
								: "Connect a Shopify store to load tickets, orders, and customers."}
						</p>
						<div className="mt-4 space-y-2">
							<div className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3">
								<span className="text-sm">Status</span>
								<span className="text-base font-semibold">
									{data.shopConnected ? "Connected" : "Not connected"}
								</span>
							</div>
							{data.shopDomain ? (
								<div className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3">
									<span className="text-sm">Store</span>
									<span className="text-base font-semibold">
										{data.shopDomain}
									</span>
								</div>
							) : null}
						</div>
						{storeError ? (
							<p className="mt-3 text-sm leading-6 text-red-700">
								{storeError}
							</p>
						) : null}
						{confirmDisconnect ? (
							<div className="mt-4 rounded-xl bg-surface px-4 py-3">
								<p className="text-sm leading-6 text-zinc-600">
									Disconnect {data.desk.accountName}? The desk and its tickets
									stay.
								</p>
								<div className="mt-3 flex gap-2">
									<button
										type="button"
										disabled={storePending}
										onClick={() => setConfirmDisconnect(false)}
										className="flex h-11 flex-1 items-center justify-center rounded-xl bg-surface-muted text-sm font-semibold hover:opacity-90">
										Cancel
									</button>
									<button
										type="button"
										disabled={storePending}
										onClick={() => void disconnectStore()}
										className="flex h-11 flex-1 items-center justify-center rounded-xl bg-foreground text-sm font-semibold text-background hover:opacity-90 disabled:opacity-60">
										{storePending ? "Disconnecting…" : "Disconnect"}
									</button>
								</div>
							</div>
						) : (
							<div className="mt-4 space-y-2">
								{storeUrl ? (
									<a
										href={storeUrl}
										target="_blank"
										rel="noreferrer"
										className="flex h-11 items-center justify-center rounded-xl bg-foreground text-sm font-semibold text-background hover:opacity-90">
										Open store
									</a>
								) : null}
								{canManageStore && data.shopConnected ? (
									<button
										type="button"
										onClick={() => setConfirmDisconnect(true)}
										className="flex h-11 w-full items-center justify-center rounded-xl bg-surface text-sm font-semibold hover:opacity-90">
										Disconnect store
									</button>
								) : null}
								{canManageStore && !data.shopConnected ? (
									<button
										type="button"
										onClick={() => startConnect()}
										className="flex h-11 w-full items-center justify-center rounded-xl bg-foreground text-sm font-semibold text-background hover:opacity-90">
										{data.shopDomain ? "Reconnect store" : "Connect store"}
									</button>
								) : null}
							</div>
						)}
					</>
				) : (
					<>
						<h2 className="text-xl font-semibold tracking-tight">
							{section.title}
						</h2>
						<p className="mt-2 text-sm leading-6 text-zinc-600">
							{section.desc}
						</p>
						<div className="mt-4 space-y-2">
							{section.id === "bc" && !data.shopConnected ? (
								<p className="rounded-xl bg-surface px-4 py-3 text-sm leading-6 text-zinc-600">
									Connect a Shopify store to load ticket counts. You can still
									open the desk and use Settings.
								</p>
							) : null}
							{(section.id === "operations" || section.id === "bb") &&
							!data.shopConnected ? (
								<p className="rounded-xl bg-surface px-4 py-3 text-sm leading-6 text-zinc-600">
									Connect a Shopify store to load this section’s catalog,
									orders, and customers.
								</p>
							) : null}
							{notices.map((notice) => (
								<p
									key={notice.text}
									className="rounded-xl bg-surface px-4 py-3 text-sm leading-6 text-zinc-600">
									{notice.text}
								</p>
							))}
							{rows.length ? (
								rows.map((row) => (
									<div
										key={row.label}
										className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3">
										<span className="text-sm">{row.label}</span>
										<span className="text-base font-semibold">{row.value}</span>
									</div>
								))
							) : section.id === "bb" ? (
								<p className="rounded-xl bg-surface px-4 py-3 text-sm leading-6 text-zinc-600">
									Open the wholesale CRM to track accounts, shipments, and
									Shopify customers.
								</p>
							) : section.id === "operations" ? (
								<p className="rounded-xl bg-surface px-4 py-3 text-sm leading-6 text-zinc-600">
									Open the operations planner to track inventory, plan units,
									raise purchase orders, and follow inbound shipments.
								</p>
							) : null}
						</div>
						{(section.id === "operations" || section.id === "bb") &&
						!data.shopConnected &&
						canManageStore ? (
							<button
								type="button"
								onClick={() =>
									startConnect(
										section.id === "operations" ? "/operations" : "/wholesale",
									)
								}
								className="mt-4 flex h-11 w-full items-center justify-center rounded-xl bg-foreground text-sm font-semibold text-background hover:opacity-90">
								Connect Shopify
							</button>
						) : null}
						<Link
							href={section.href}
							className="mt-4 flex h-11 items-center justify-center rounded-xl bg-foreground text-sm font-semibold text-background hover:opacity-90">
							{section.openLabel}
						</Link>
					</>
				)}
			</aside>
		</main>
	);
}
