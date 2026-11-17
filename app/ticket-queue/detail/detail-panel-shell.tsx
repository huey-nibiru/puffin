"use client";

import { useState, type ReactNode } from "react";
import { cn } from "../_shared/cn";
import { useTicketMobile } from "../shell/ticket-mobile";
import {
	TicketIntegrationsSidebar,
	type TicketDetailApp,
} from "./ticket-integrations-sidebar";

type DetailPanelShellProps = {
	activeApp: TicketDetailApp;
	onSelectApp: (app: TicketDetailApp) => void;
	rechargeConnected?: boolean;
	showSlack?: boolean;
	children: ReactNode;
};

export function DetailPanelShell({
	activeApp,
	onSelectApp,
	rechargeConnected = false,
	showSlack = false,
	children,
}: DetailPanelShellProps) {
	const { detailsOpen } = useTicketMobile();
	const [panelCollapsed, setPanelCollapsed] = useState(false);

	function selectApp(app: TicketDetailApp) {
		onSelectApp(app);
		setPanelCollapsed(false);
	}

	return (
		<div
			className={cn(
				"flex h-full shrink-0",
				"max-lg:fixed max-lg:inset-0 max-lg:z-40 max-lg:transition-transform",
				detailsOpen
					? "max-lg:translate-x-0"
					: "max-lg:pointer-events-none max-lg:invisible max-lg:translate-x-full",
			)}>
			<aside
				className={cn(
					"ticket-detail-panel flex h-full min-h-0 flex-col overflow-clip bg-surface-muted transition-[width,opacity] duration-200",
					"max-lg:border-l-0",
					"border-l border-zinc-200",
					panelCollapsed
						? "pointer-events-none w-0 min-w-0 border-l-0 opacity-0"
						: "w-full min-w-0 opacity-100 lg:w-[380px]",
				)}>
				{children}
			</aside>

			<TicketIntegrationsSidebar
				activeApp={activeApp}
				onSelect={selectApp}
				panelCollapsed={panelCollapsed}
				onTogglePanel={() => setPanelCollapsed((prev) => !prev)}
				rechargeConnected={rechargeConnected}
				showSlack={showSlack}
			/>
		</div>
	);
}
