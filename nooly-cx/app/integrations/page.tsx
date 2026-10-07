import { auth } from "@/lib/auth";
import { MobileMenuButton, Sidebar } from "@/app/ticket-queue/shell/sidebar";
import { isRechargeConfigured } from "@/lib/recharge/client";
import { IntegrationGrid } from "./integration-grid";

type IntegrationsPageProps = {
	searchParams: Promise<{ app?: string }>;
};

export default async function IntegrationsPage({ searchParams }: IntegrationsPageProps) {
	const session = await auth();

	const selected = (await searchParams).app ?? null;

	if (!session?.hasAccess) {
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
			<Sidebar activeView="integrations" />

			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
				<div className="border-b border-zinc-200 px-4 py-4 sm:px-10">
					<div className="flex items-center gap-2">
						<MobileMenuButton />
						<h1 className="text-lg font-bold tracking-tight text-foreground">
							Integrations
						</h1>
					</div>
					<p className="mt-1 text-sm text-zinc-500 max-lg:pl-10">
						Connect third-party apps and sales channels so their messages land in the
						ticket queue.
					</p>
				</div>

				<div className="flex-1 overflow-y-auto px-6 py-6 sm:px-10">
					<IntegrationGrid
						rechargeConnected={isRechargeConfigured()}
						selected={selected}
					/>
				</div>
			</main>
		</div>
	);
}
