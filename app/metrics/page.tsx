import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { DeskFrame } from "@/app/home/desk/frame";
import { MobileMenuButton } from "@/app/ticket-queue/shell/sidebar";
import {
	formatCurrency,
	formatHandleMinutes,
} from "@/app/ticket-queue/_shared/format";

export default async function MetricsPage() {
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

	const [currentUser] = await db
		.select({
			name: users.name,
			ticketsClosedCount: users.ticketsClosedCount,
			avgHandleMinutes: users.avgHandleMinutes,
			aiOverrideRate: users.aiOverrideRate,
			refundsApprovedCents: users.refundsApprovedCents,
			openClaimedCount: users.openClaimedCount,
		})
		.from(users)
		.where(eq(users.id, session.user.id))
		.limit(1);

	if (!currentUser) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const avgHandle = currentUser.avgHandleMinutes
		? Number(currentUser.avgHandleMinutes)
		: null;
	const overrideRate = Number(currentUser.aiOverrideRate);
	const refundsApproved = currentUser.refundsApprovedCents / 100;

	return (
		<DeskFrame title="Reports" active="metrics" fill showHeader={false}>
			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
				<div className="border-b border-zinc-200 px-4 py-4 sm:px-10">
					<div className="flex items-center gap-2">
						<MobileMenuButton />
						<h1 className="text-lg font-bold tracking-tight text-foreground">
							My Metrics
						</h1>
					</div>
					<p className="mt-1 text-sm text-zinc-500 max-lg:pl-10">
						{currentUser.name
							? `${currentUser.name}'s queue standing`
							: "Your queue standing"}
					</p>
				</div>

				<div className="flex-1 overflow-y-auto px-6 py-6 sm:px-10">
					<div className="max-w-3xl space-y-8">
						<section>
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Today
							</p>
							<div className="mt-2 grid gap-3 sm:grid-cols-2">
								<MetricCard
									label="Open claimed"
									value={String(currentUser.openClaimedCount)}
									detail="Currently assigned to you"
								/>
							</div>
						</section>

						<section>
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Throughput
							</p>
							<div className="mt-2 grid gap-3 sm:grid-cols-2">
								<MetricCard
									label="Tickets closed"
									value={String(currentUser.ticketsClosedCount)}
									detail="Lifetime"
								/>
								<MetricCard
									label="Refunds approved"
									value={formatCurrency(refundsApproved)}
									detail="Lifetime"
								/>
							</div>
						</section>

						<section>
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Speed & judgment
							</p>
							<div className="mt-2 grid gap-3 sm:grid-cols-2">
								<MetricCard
									label="Average handle time"
									value={
										avgHandle == null
											? "—"
											: formatHandleMinutes(avgHandle)
									}
									detail="Open to close"
								/>
								<MetricCard
									label="AI override rate"
									value={
										Number.isFinite(overrideRate)
											? `${Math.round(overrideRate * 100)}%`
											: "—"
									}
									detail="Actions you changed from the proposal"
								/>
							</div>
						</section>
					</div>
				</div>
			</main>
		</DeskFrame>
	);
}

function MetricCard({
	label,
	value,
	detail,
}: {
	label: string;
	value: string;
	detail: string;
}) {
	return (
		<div className="rounded-xl border border-zinc-200 bg-surface p-4">
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{label}
			</p>
			<p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
				{value}
			</p>
			<p className="mt-1 text-sm text-zinc-500">{detail}</p>
		</div>
	);
}
