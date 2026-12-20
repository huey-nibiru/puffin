import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { loadDesk } from "@/lib/analytics/service";
import { auth } from "@/lib/auth";
import { HelpdeskShell } from "./shell";

/** Shown on store pages until this account's workspace has a Shopify connection. */
export function ConnectStorePanel() {
	return (
		<main className="flex min-h-0 flex-1 items-center justify-center bg-surface px-6">
			<div className="max-w-md text-center">
				<h1 className="text-lg font-semibold tracking-tight text-foreground">
					Connect a Shopify store
				</h1>
				<p className="mt-2 text-sm leading-6 text-zinc-600">
					You can look around and use Settings without a store. Tickets,
					customers, orders, and the rest of the desk start after the store is
					connected.
				</p>
				<Link
					href="/settings/store"
					className="mt-6 inline-flex h-10 items-center rounded-full bg-[#F15A22] px-5 text-sm font-semibold text-white hover:bg-[#D84315]">
					Connect a store
				</Link>
			</div>
		</main>
	);
}

/** Home desk chrome around the rest of the signed-in app. */
export async function DeskFrame({
	title,
	active,
	fill = false,
	showHeader = true,
	inboxChannel = "",
	activeInboxId = "",
	requiresStore = true,
	settings,
	children,
}: {
	title: string;
	active: string;
	fill?: boolean;
	showHeader?: boolean;
	inboxChannel?: "" | "gmail";
	activeInboxId?: string;
	requiresStore?: boolean;
	settings?: boolean;
	children: ReactNode;
}) {
	const session = await auth();
	if (!session?.user?.id) redirect("/login");
	const desk = await loadDesk();
	if (!desk) redirect("/login");
	return (
		<HelpdeskShell
			desk={desk}
			active={active}
			title={title}
			fill={fill}
			showHeader={showHeader}
			inboxChannel={inboxChannel}
			activeInboxId={activeInboxId}
			settings={settings}>
			{requiresStore && !session.shopConnected ? <ConnectStorePanel /> : children}
		</HelpdeskShell>
	);
}
