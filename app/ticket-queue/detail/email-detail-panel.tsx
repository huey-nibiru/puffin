"use client";

import { useState } from "react";
import { CloseIcon } from "../_shared/icons";
import { DetailPanelShell } from "./detail-panel-shell";
import type { TicketDetailApp } from "./ticket-integrations-sidebar";
import { CustomerProfileCard } from "../action-cards/customer-profile-card";
import { ShopifyOrdersPanel, type ShopifyOrderListItem } from "../action-cards/shopify-orders-panel";
import { CustomerContextPanel } from "./customer-context-panel";
import { useTicketMobile } from "../shell/ticket-mobile";
import type { CustomerProfile } from "../_shared/queue-types";

export type EmailDetailCustomer = {
	name: string | null;
	email: string | null;
	orders: ShopifyOrderListItem[];
};

type EmailDetailPanelProps = {
	customer: EmailDetailCustomer;
	/** Store profile for this email. Null when the message has no customer address. */
	profile?: CustomerProfile | null;
};

export function EmailDetailPanel({ customer, profile = null }: EmailDetailPanelProps) {
	const { closeDetails } = useTicketMobile();
	const [activeApp, setActiveApp] = useState<TicketDetailApp>("customer");
	const displayName =
		profile?.name?.trim() ||
		customer.name?.trim() ||
		customer.email?.trim() ||
		"Unknown customer";
	const displayEmail = profile?.email || customer.email;
	const orders = profile?.recentOrders ?? customer.orders;

	return (
		<DetailPanelShell activeApp={activeApp} onSelectApp={setActiveApp}>
			{activeApp === "customer" ? (
				<div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
					<button
						type="button"
						onClick={closeDetails}
						aria-label="Close customer details"
						className="mb-3 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-surface/70 lg:hidden">
						<CloseIcon className="h-4 w-4" />
					</button>

					{profile ? (
						<CustomerProfileCard profile={profile} />
					) : (
						<div className="overflow-hidden rounded-2xl border border-zinc-200 bg-surface">
							<div className="px-4 py-4">
								<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
									Name
								</p>
								<p className="mt-1 truncate text-[15px] font-semibold tracking-tight text-foreground">
									{displayName}
								</p>
								{customer.email && customer.name?.trim() && (
									<p className="mt-1 truncate text-[13px] text-zinc-500">
										{customer.email}
									</p>
								)}
							</div>
						</div>
					)}
				</div>
			) : activeApp === "customer-context" ? (
				<CustomerContextPanel
					key={displayEmail ?? "unknown"}
					email={displayEmail}
					name={profile?.name ?? customer.name}
				/>
			) : (
				<>
					<div className="flex items-center gap-2 border-b border-zinc-200 px-5 py-3 lg:hidden">
						<button
							type="button"
							onClick={closeDetails}
							aria-label="Close customer details"
							className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-surface/70">
							<CloseIcon className="h-4 w-4" />
						</button>
						<span className="text-sm font-medium text-foreground">
							Shopify Orders
						</span>
					</div>
					<ShopifyOrdersPanel
						orders={orders}
						customerName={displayName}
						customerEmail={displayEmail ?? ""}
					/>
				</>
			)}
		</DetailPanelShell>
	);
}
