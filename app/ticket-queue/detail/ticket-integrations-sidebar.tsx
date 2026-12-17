"use client";

import type { ComponentType } from "react";
import { cn } from "../_shared/cn";
import { ChevronLeftIcon, ContextIcon, CustomerIcon, ShopifyLogoIcon } from "../_shared/icons";

export type TicketDetailApp =
	| "customer"
	| "context"
	| "shopify-orders"
	| "recharge"
	| "slack";

type TicketIntegrationsSidebarProps = {
	activeApp: TicketDetailApp;
	onSelect: (app: TicketDetailApp) => void;
	panelCollapsed: boolean;
	onTogglePanel: () => void;
	rechargeConnected: boolean;
};

const APPS: {
	id: TicketDetailApp;
	label: string;
	icon?: ComponentType<{ className?: string }>;
	imageSrc?: string;
}[] = [
	{ id: "customer", label: "Customer overview", icon: CustomerIcon },
	{ id: "context", label: "Customer context", icon: ContextIcon },
	{ id: "shopify-orders", label: "Shopify orders", icon: ShopifyLogoIcon },
	{
		id: "recharge",
		label: "Recharge subscriptions",
		imageSrc: "/integrations/recharge.png",
	},
];

export function TicketIntegrationsSidebar({
	activeApp,
	onSelect,
	panelCollapsed,
	onTogglePanel,
	rechargeConnected,
}: TicketIntegrationsSidebarProps) {
	const apps = APPS.filter((app) => app.id !== "recharge" || rechargeConnected);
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
						{app.imageSrc ? (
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
