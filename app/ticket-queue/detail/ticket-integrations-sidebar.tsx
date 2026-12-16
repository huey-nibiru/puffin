"use client";

import type { ComponentType } from "react";
import { cn } from "../_shared/cn";
import {
	ChevronLeftIcon,
	CustomerContextIcon,
	CustomerIcon,
	ShopifyLogoIcon,
} from "../_shared/icons";

export type TicketDetailApp =
	| "customer"
	| "customer-context"
	| "shopify-orders"
	| "recharge"
	| "slack";

type TicketIntegrationsSidebarProps = {
	activeApp: TicketDetailApp;
	onSelect: (app: TicketDetailApp) => void;
	panelCollapsed: boolean;
	onTogglePanel: () => void;
	rechargeConnected: boolean;
	showSlack?: boolean;
};

const APPS: {
	id: TicketDetailApp;
	label: string;
	icon?: ComponentType<{ className?: string }>;
	imageSrc?: string;
}[] = [
	{ id: "customer", label: "Customer overview", icon: CustomerIcon },
	{ id: "customer-context", label: "Customer context", icon: CustomerContextIcon },
	{ id: "shopify-orders", label: "Shopify orders", icon: ShopifyLogoIcon },
	{
		id: "recharge",
		label: "Recharge subscriptions",
		imageSrc: "/integrations/recharge.png",
	},
	{ id: "slack", label: "Send to Slack" },
];

export function TicketIntegrationsSidebar({
	activeApp,
	onSelect,
	panelCollapsed,
	onTogglePanel,
	rechargeConnected,
	showSlack = false,
}: TicketIntegrationsSidebarProps) {
	const apps = APPS.filter((app) => {
		if (app.id === "recharge") return rechargeConnected;
		if (app.id === "slack") return showSlack;
		return true;
	});
	return (
		<nav
			aria-label="App integrations"
			className="flex h-full w-[var(--sidebar-icon-bar)] shrink-0 flex-col items-center gap-1 border-l border-zinc-200 bg-surface py-2 dark:border-zinc-200 dark:bg-surface">
			<button
				type="button"
				title={panelCollapsed ? "Expand ticket details" : "Collapse ticket details"}
				aria-label={panelCollapsed ? "Expand ticket details" : "Collapse ticket details"}
				aria-expanded={!panelCollapsed}
				onClick={onTogglePanel}
				className="mb-0.5 hidden h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-surface-muted hover:text-zinc-800 lg:flex">
				<ChevronLeftIcon
					className={cn(
						"h-4 w-4 transition-transform",
						panelCollapsed ? "" : "rotate-180",
					)}
				/>
			</button>
			{apps.map((app) => {
				const active = !panelCollapsed && activeApp === app.id;
				const Icon = app.icon;
				return (
					<button
						key={app.id}
						type="button"
						title={app.label}
						aria-label={app.label}
						aria-pressed={active}
						onClick={() => onSelect(app.id)}
						className={cn(
							"flex h-9 w-9 items-center justify-center rounded-lg transition-colors",
							active
								? "bg-accent-soft text-accent"
								: "text-zinc-500 hover:bg-surface-muted hover:text-zinc-800",
						)}>
						{app.id === "slack" ? (
							<SlackIcon />
						) : app.imageSrc ? (
							<img
								src={app.imageSrc}
								alt=""
								className="h-5 w-5 rounded-sm object-cover"
							/>
						) : Icon ? (
							<Icon className="h-5 w-5" />
						) : null}
					</button>
				);
			})}
		</nav>
	);
}

function SlackIcon() {
	return (
		<svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
			<path
				fill="#E01E5A"
				d="M6 15a2 2 0 0 1-2 2 2 2 0 0 1-2-2 2 2 0 0 1 2-2h2v2zm1 0a2 2 0 0 1 2-2 2 2 0 0 1 2 2v5a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-5z"
			/>
			<path
				fill="#36C5F0"
				d="M9 6a2 2 0 0 1-2-2 2 2 0 0 1 2-2 2 2 0 0 1 2 2v2H9zm0 1a2 2 0 0 1 2 2 2 2 0 0 1-2 2H4a2 2 0 0 1-2-2 2 2 0 0 1 2-2h5z"
			/>
			<path
				fill="#2EB67D"
				d="M18 9a2 2 0 0 1 2-2 2 2 0 0 1 2 2 2 2 0 0 1-2 2h-2V9zm-1 0a2 2 0 0 1-2 2 2 2 0 0 1-2-2V4a2 2 0 0 1 2-2 2 2 0 0 1 2 2v5z"
			/>
			<path
				fill="#ECB22E"
				d="M15 18a2 2 0 0 1 2 2 2 2 0 0 1-2 2 2 2 0 0 1-2-2v-2h2zm0-1a2 2 0 0 1-2-2 2 2 0 0 1 2-2h5a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-5z"
			/>
		</svg>
	);
}
