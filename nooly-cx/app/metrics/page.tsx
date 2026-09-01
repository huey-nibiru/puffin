import { and, eq, gte, sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { tickets, users } from "@/db/schema";
import { Sidebar } from "@/app/ticket-queue/sidebar";
import {
	formatCurrency,
	formatHandleMinutes,
} from "@/app/ticket-queue/format";

export default async function MetricsPage() {
	const session = await auth();

	if (!session?.hasAccess || !session.user?.id) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-white">
				<p className="text-sm font-medium tracking-wide text-black">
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
			closeTargetDaily: users.closeTargetDaily,
			maxOpenTickets: users.maxOpenTickets,
		})
		.from(users)
		.where(eq(users.id, session.user.id))
		.limit(1);

	if (!currentUser) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-white">
				<p className="text-sm font-medium tracking-wide text-black">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const [todayRow] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(tickets)
		.where(
			and(
				eq(tickets.assignedTo, session.user.id),
				eq(tickets.status, "closed"),
				gte(
					tickets.resolvedAt,
					sql`date_trunc('day', timezone('America/New_York', now())) AT TIME ZONE 'America/New_York'`,
				),
			),
		);

	const closedToday = todayRow?.count ?? 0;
	const avgHandle = currentUser.avgHandleMinutes
		? Number(currentUser.avgHandleMinutes)
		: null;
	const overrideRate = Number(currentUser.aiOverrideRate);
	const refundsApproved = currentUser.refundsApprovedCents / 100;

	return (
		<div className="flex h-screen bg-[#FAF7EF] font-sans">
			<Sidebar activeView="metrics" />

			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
				<div className="border-b border-zinc-200 px-6 py-4 sm:px-10">
					<h1 className="text-lg font-bold tracking-tight text-black">
						My Metrics
					</h1>
					<p className="mt-1 text-sm text-zinc-500">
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
									label="Closed today"
									value={String(closedToday)}
									detail={`Target ${currentUser.closeTargetDaily} / day`}
									progress={
										currentUser.closeTargetDaily > 0
											? closedToday / currentUser.closeTargetDaily
											: null
									}
								/>
								<MetricCard
									label="Open claimed"
									value={String(currentUser.openClaimedCount)}
									detail={`Cap ${currentUser.maxOpenTickets}`}
									progress={
										currentUser.maxOpenTickets > 0
											? currentUser.openClaimedCount /
												currentUser.maxOpenTickets
											: null
									}
									caution={
										currentUser.openClaimedCount >=
										currentUser.maxOpenTickets
									}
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
		</div>
	);
}

function MetricCard({
	label,
	value,
	detail,
	progress = null,
	caution = false,
}: {
	label: string;
	value: string;
	detail: string;
	progress?: number | null;
	caution?: boolean;
}) {
	return (
		<div className="rounded-xl border border-zinc-200 bg-white p-4">
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{label}
			</p>
			<p className="mt-1 text-2xl font-semibold tracking-tight text-black">
				{value}
			</p>
			<p className="mt-1 text-sm text-zinc-500">{detail}</p>
			{progress != null && (
				<div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-100">
					<div
						className={`h-full rounded-full ${
							caution ? "bg-amber-400" : "bg-[#F5D949]"
						}`}
						style={{
							width: `${Math.min(100, Math.max(0, progress * 100))}%`,
						}}
					/>
				</div>
			)}
		</div>
	);
}
