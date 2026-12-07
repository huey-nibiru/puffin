import type { ReactNode } from "react";
import { MobileMenuButton, Sidebar } from "@/app/ticket-queue/shell/sidebar";
import { auth } from "@/lib/auth";
import { SettingsNav } from "./settings-nav";

export default async function SettingsLayout({
	children,
}: {
	children: ReactNode;
}) {
	const session = await auth();

	if (!session?.hasAccess || !session.user?.id) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	return (
		<div className="flex h-dvh overflow-hidden bg-canvas font-sans">
			<Sidebar activeView="settings" />
			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
				<div className="border-b border-zinc-200 px-4 py-4 sm:px-6">
					<div className="flex items-center gap-2">
						<MobileMenuButton />
						<h1 className="text-lg font-bold tracking-tight text-foreground">
							Settings
						</h1>
					</div>
				</div>
				<div className="flex min-h-0 flex-1 flex-col lg:flex-row">
					<div className="border-b border-zinc-200 lg:w-60 lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:px-3 lg:py-4">
						<SettingsNav isAdmin={session.role === "admin"} />
					</div>
					<div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 sm:px-10">
						<div className="max-w-2xl">{children}</div>
					</div>
				</div>
			</main>
		</div>
	);
}
