import { and, eq, gte } from "drizzle-orm";

import { db } from "@/db";
import { actions, tickets } from "@/db/schema";
import { parseDamageIntake, damageIntakeIncomplete } from "@/lib/triage/damage-intake";
import type { AgentGuardrailContext } from "@/lib/triage/agent-tool";

const SAFETY =
	/\b(allerg|celiac|anaphyla|illness|sick|injur|lawsuit|lawyer|chargeback|wholesale|press|journalist)\b/i;

export async function loadGuardrailContext(input: {
	ticketId: string;
	customerEmail: string;
	orderId: string | null;
	category: string | null;
	emailText: string;
	refundAmount?: number | null;
	replacementValue?: number | null;
	hasShippingAddress?: boolean;
	orderUnfulfilled?: boolean;
	humanOverride?: boolean;
	writerOwnsOrder?: boolean;
	hasSelectedUnits?: boolean;
}): Promise<AgentGuardrailContext> {
	const startOfDay = new Date();
	startOfDay.setHours(0, 0, 0, 0);

	const executed = await db
		.select({
			type: actions.type,
			executedAt: actions.executedAt,
			payload: actions.payload,
			ticketId: actions.ticketId,
			executionResult: actions.executionResult,
		})
		.from(actions)
		.where(
			and(eq(actions.status, "approved"), gte(actions.executedAt, startOfDay)),
		);

	let dailyRefundCents = 0;
	let dailyRefundCount = 0;
	let dailyReplacementCount = 0;
	let dailyReplacementCents = 0;
	for (const row of executed) {
		if (!row.executedAt) continue;
		if (row.type === "issue_refund") {
			dailyRefundCount += 1;
			const amount =
				typeof (row.executionResult as { refundAmount?: unknown } | null)
					?.refundAmount === "number"
					? ((row.executionResult as { refundAmount: number }).refundAmount ?? 0)
					: typeof (row.payload as { refundAmount?: unknown } | null)
								?.refundAmount === "number"
						? ((row.payload as { refundAmount: number }).refundAmount ?? 0)
						: 0;
			dailyRefundCents += Math.round(amount * 100);
		}
		if (row.type === "issue_replacement") {
			dailyReplacementCount += 1;
			const value =
				typeof (row.executionResult as { replacementValue?: unknown } | null)
					?.replacementValue === "number"
					? ((row.executionResult as { replacementValue: number })
							.replacementValue ?? 0)
					: typeof (row.payload as { replacementValue?: unknown } | null)
								?.replacementValue === "number"
						? ((row.payload as { replacementValue: number }).replacementValue ??
							0)
						: 0;
			dailyReplacementCents += Math.round(value * 100);
		}
	}

	const customerTickets = await db
		.select({
			id: tickets.id,
			orderId: tickets.orderId,
			damageIntake: tickets.damageIntake,
		})
		.from(tickets)
		.where(eq(tickets.customerEmail, input.customerEmail));

	const ticketIds = customerTickets.map((row) => row.id);
	let priorRefundOnOrder = false;
	let lastRefundAt: Date | null = null;
	let priorReplacementCount = 0;
	if (ticketIds.length) {
		const history = await db
			.select({
				type: actions.type,
				executedAt: actions.executedAt,
				ticketId: actions.ticketId,
			})
			.from(actions)
			.where(eq(actions.status, "approved"));
		for (const row of history) {
			if (!row.executedAt || !ticketIds.includes(row.ticketId)) continue;
			const ticket = customerTickets.find((item) => item.id === row.ticketId);
			if (row.type === "issue_refund") {
				if (ticket?.orderId && ticket.orderId === input.orderId) {
					priorRefundOnOrder = true;
				}
				if (!lastRefundAt || row.executedAt > lastRefundAt) {
					lastRefundAt = row.executedAt;
				}
			}
			if (row.type === "issue_replacement") priorReplacementCount += 1;
		}
	}

	const [ticket] = await db
		.select({ damageIntake: tickets.damageIntake })
		.from(tickets)
		.where(eq(tickets.id, input.ticketId))
		.limit(1);
	const intake = parseDamageIntake(ticket?.damageIntake);
	const daysSinceRefund = lastRefundAt
		? Math.floor((Date.now() - lastRefundAt.getTime()) / 86_400_000)
		: null;

	return {
		refundAmountCents:
			input.refundAmount != null ? Math.round(input.refundAmount * 100) : null,
		replacementValueCents:
			input.replacementValue != null
				? Math.round(input.replacementValue * 100)
				: null,
		writerOwnsOrder: input.writerOwnsOrder ?? Boolean(input.orderId),
		damageIntakeIncomplete:
			input.category === "damaged_item" && damageIntakeIncomplete(intake),
		safetyEscalate: SAFETY.test(input.emailText),
		dailyRefundCents,
		dailyRefundCount,
		dailyReplacementCount,
		dailyReplacementCents,
		priorRefundOnOrder,
		customerRefundedWithinDays: daysSinceRefund,
		priorReplacementCount,
		humanOverride: input.humanOverride === true,
		hasRefundableUnits: input.hasSelectedUnits,
		hasShippingAddress: input.hasShippingAddress,
		orderUnfulfilled: input.orderUnfulfilled,
	};
}
