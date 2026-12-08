import { auth } from "@/lib/auth";
import { getLatestBriefing } from "@/lib/briefing/store";
import { DeskFrame } from "@/app/home/desk/frame";
import { MobileMenuButton } from "@/app/ticket-queue/shell/sidebar";
import { BriefingPanel } from "./briefing-panel";

export default async function BriefingPage() {
	const session = await auth();
	if (!session?.hasAccess) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const briefing = await getLatestBriefing();
	const updatedAt = briefing
		? new Intl.DateTimeFormat("en-US", {
				dateStyle: "medium",
				timeStyle: "short",
				timeZone: "America/New_York",
			}).format(briefing.createdAt)
		: null;

	return (
		<DeskFrame title="What's going on" active="briefing" fill>
			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
				<div className="border-b border-zinc-200 px-4 py-4 sm:px-10">
					<div className="flex items-center gap-2">
						<MobileMenuButton />
						<div>
							<h1 className="text-lg font-bold tracking-tight text-foreground">
								What's going on
							</h1>
							<p className="mt-0.5 text-sm text-zinc-500">
								{updatedAt
									? `Updated ${updatedAt} ET. Informational drafts read the active items.`
									: "Informational drafts read the active items on this memo."}
							</p>
						</div>
					</div>
				</div>
				<div className="flex-1 overflow-y-auto px-6 py-6 sm:px-10 sm:py-8">
					<BriefingPanel
						briefing={
							briefing
								? {
										id: briefing.id,
										updatedAt: briefing.createdAt.toISOString(),
										items: briefing.items,
									}
								: null
						}
					/>
				</div>
			</main>
		</DeskFrame>
	);
}
