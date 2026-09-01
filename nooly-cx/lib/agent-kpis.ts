import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

function handleMinutesSince(openedAt: Date, closedAt: Date): number {
	const minutes = (closedAt.getTime() - openedAt.getTime()) / 60_000;
	if (!Number.isFinite(minutes) || minutes < 0) return 0;
	return Math.round(minutes * 100) / 100;
}

export async function incrementOpenClaimed(userId: string): Promise<void> {
	await db
		.update(users)
		.set({
			openClaimedCount: sql`${users.openClaimedCount} + 1`,
			updatedAt: new Date(),
		})
		.where(eq(users.id, userId));
}

export async function decrementOpenClaimed(userId: string): Promise<void> {
	await db
		.update(users)
		.set({
			openClaimedCount: sql`greatest(${users.openClaimedCount} - 1, 0)`,
			updatedAt: new Date(),
		})
		.where(eq(users.id, userId));
}

/** Ticket-open → close, including time spent in the unassigned queue. */
export async function recordTicketClosed(
	userId: string,
	openedAt: Date,
	closedAt: Date = new Date(),
): Promise<void> {
	const handleMinutes = handleMinutesSince(openedAt, closedAt);
	await db
		.update(users)
		.set({
			ticketsClosedCount: sql`${users.ticketsClosedCount} + 1`,
			openClaimedCount: sql`greatest(${users.openClaimedCount} - 1, 0)`,
			avgHandleMinutes: sql`round(
				(
					coalesce(${users.avgHandleMinutes}::numeric, 0) * ${users.ticketsClosedCount}
					+ ${handleMinutes}
				) / (${users.ticketsClosedCount} + 1),
				2
			)`,
			updatedAt: closedAt,
		})
		.where(eq(users.id, userId));
}

export async function recordActionReviewed(
	userId: string,
	options: { overridden: boolean; refundCents?: number },
): Promise<void> {
	const overrideBit = options.overridden ? 1 : 0;
	const refundCents = Math.max(0, Math.round(options.refundCents ?? 0));
	await db
		.update(users)
		.set({
			actionsReviewedCount: sql`${users.actionsReviewedCount} + 1`,
			aiOverrideRate: sql`round(
				(
					${users.aiOverrideRate}::numeric * ${users.actionsReviewedCount}
					+ ${overrideBit}
				) / (${users.actionsReviewedCount} + 1),
				3
			)`,
			refundsApprovedCents: sql`${users.refundsApprovedCents} + ${refundCents}`,
			updatedAt: new Date(),
		})
		.where(eq(users.id, userId));
}
