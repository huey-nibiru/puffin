"use server";

import { and, desc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { actions, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { canEditTicket } from "../_shared/can-edit-ticket";
import { parseItemQuantitySelections } from "@/lib/shopify/line-quantity";
import { getOrderById } from "@/lib/shopify/orders";
import {
	MAX_RESOLUTION_BATCH,
	namedUnitsForRemark,
	skipReasonForBatchTicket,
} from "@/lib/tickets/batch-resolution";
import { formatTicketNumber } from "@/lib/workspace";
import { confirmTicketAction } from "./select-action";
import {
	formatUnitRemark,
	valueFromUnitSelections,
} from "@/lib/shopify/unit-selection";
import { confirmGuardrailBlock } from "@/lib/triage/confirm-guardrails";

const TICKET_UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type BatchResolutionKind = "issue_refund" | "issue_replacement";

export type BatchPreviewRow = {
	ticketId: string;
	ticketNumber: string;
	customer: string;
	order: string | null;
	action: BatchResolutionKind;
	units: string;
	amountLabel: string | null;
	skipReason: string | null;
	guardrailNote: string | null;
};

export type BatchPreview = {
	rows: BatchPreviewRow[];
	totalAmount: number;
	cap: number;
};

export type BatchExecuteResult = {
	ok: boolean;
	updated: number;
	failed: number;
	failedTicketIds: string[];
	error: string | null;
	results: Array<{ ticketId: string; ok: boolean; message: string }>;
};

function cleanIds(ids: string[]): string[] {
	return [...new Set(ids.filter((id) => TICKET_UUID_RE.test(id)))].slice(
		0,
		MAX_RESOLUTION_BATCH,
	);
}

export async function previewBatchResolution(
	ids: string[],
	kind: BatchResolutionKind,
): Promise<BatchPreview> {
	const session = await auth();
	if (!session?.user?.id) {
		return { rows: [], totalAmount: 0, cap: MAX_RESOLUTION_BATCH };
	}
	const ticketIds = cleanIds(ids);
	const rows = await loadPreviewRows(ticketIds, kind, session);
	const totalAmount = rows.reduce((sum, row) => {
		if (row.skipReason || !row.amountLabel) return sum;
		const amount = Number(row.amountLabel.replace(/[^0-9.]/g, ""));
		return sum + (Number.isFinite(amount) ? amount : 0);
	}, 0);
	return { rows, totalAmount, cap: MAX_RESOLUTION_BATCH };
}

export async function executeBatchResolution(
	ids: string[],
	kind: BatchResolutionKind,
	overrideLimits = false,
): Promise<BatchExecuteResult> {
	const session = await auth();
	if (!session?.user?.id || !session.shopConnected) {
		return {
			ok: false,
			updated: 0,
			failed: 0,
			failedTicketIds: [],
			error: "Sign in to confirm these tickets.",
			results: [],
		};
	}
	const preview = await previewBatchResolution(ids, kind);
	const results: BatchExecuteResult["results"] = [];
	const failedTicketIds: string[] = [];
	let updated = 0;

	for (const row of preview.rows) {
		if (row.skipReason) {
			failedTicketIds.push(row.ticketId);
			results.push({
				ticketId: row.ticketId,
				ok: false,
				message: row.skipReason,
			});
			continue;
		}
		const [pending] = await db
			.select({ id: actions.id })
			.from(actions)
			.where(
				and(
					eq(actions.ticketId, row.ticketId),
					eq(actions.status, "pending_approval"),
				),
			)
			.orderBy(desc(actions.createdAt))
			.limit(1);
		if (!pending) {
			failedTicketIds.push(row.ticketId);
			results.push({
				ticketId: row.ticketId,
				ok: false,
				message: "No pending action to confirm.",
			});
			continue;
		}
		try {
			if (overrideLimits) {
				const [action] = await db
					.select({ id: actions.id, payload: actions.payload })
					.from(actions)
					.where(eq(actions.id, pending.id))
					.limit(1);
				if (action) {
					const payload =
						action.payload &&
						typeof action.payload === "object" &&
						!Array.isArray(action.payload)
							? { ...(action.payload as Record<string, unknown>) }
							: {};
					payload.guardrailOverride = true;
					await db
						.update(actions)
						.set({ payload, updatedAt: new Date() })
						.where(eq(actions.id, action.id));
				}
			}
			const result = await confirmTicketAction(row.ticketId, pending.id);
			if (result && typeof result === "object" && "error" in result) {
				failedTicketIds.push(row.ticketId);
				results.push({
					ticketId: row.ticketId,
					ok: false,
					message: String(result.error),
				});
				continue;
			}
			updated += 1;
			results.push({
				ticketId: row.ticketId,
				ok: true,
				message: "Confirmed.",
			});
		} catch (error) {
			failedTicketIds.push(row.ticketId);
			results.push({
				ticketId: row.ticketId,
				ok: false,
				message:
					error instanceof Error ? error.message : "Shopify request failed.",
			});
		}
	}

	revalidatePath("/main");
	return {
		ok: failedTicketIds.length === 0,
		updated,
		failed: failedTicketIds.length,
		failedTicketIds,
		error:
			failedTicketIds.length > 0
				? `${failedTicketIds.length} ticket${failedTicketIds.length === 1 ? "" : "s"} could not be confirmed.`
				: null,
		results,
	};
}

async function loadPreviewRows(
	ticketIds: string[],
	kind: BatchResolutionKind,
	session: { user: { id: string }; role: "admin" | "agent" | null },
): Promise<BatchPreviewRow[]> {
	if (!ticketIds.length) return [];
	const ticketRows = await db
		.select({
			id: tickets.id,
			customerName: tickets.customerName,
			customerEmail: tickets.customerEmail,
			orderId: tickets.orderId,
			assignedTo: tickets.assignedTo,
			status: tickets.status,
		})
		.from(tickets)
		.where(inArray(tickets.id, ticketIds));

	const actionRows = await db
		.select({
			ticketId: actions.ticketId,
			type: actions.type,
			status: actions.status,
			payload: actions.payload,
			executedAt: actions.executedAt,
		})
		.from(actions)
		.where(inArray(actions.ticketId, ticketIds))
		.orderBy(desc(actions.createdAt));

	const rows: BatchPreviewRow[] = [];
	for (const ticketId of ticketIds) {
		const ticket = ticketRows.find((row) => row.id === ticketId);
		if (!ticket) continue;
		const pending = actionRows.find(
			(row) => row.ticketId === ticketId && row.status === "pending_approval",
		);
		const executed = actionRows.find(
			(row) =>
				row.ticketId === ticketId &&
				row.type === kind &&
				row.executedAt != null,
		);
		const order = ticket.orderId ? await getOrderById(ticket.orderId) : null;
		const payload = pending?.payload;
		const quantities =
			kind === "issue_refund"
				? parseItemQuantitySelections(payload, "refundItemQuantities", 100)
				: parseItemQuantitySelections(
						payload,
						"replacementItemQuantities",
						100,
					);
		const skipReason = skipReasonForBatchTicket(
			{
				ticketId,
				assignedTo: ticket.assignedTo,
				canEdit: canEditTicket({
					assignedToId: ticket.assignedTo,
					userId: session.user.id,
					role: session.role,
				}),
				orderId: ticket.orderId,
				cancelled: Boolean(order?.cancelledAt),
				fullyRefunded:
					kind === "issue_refund" &&
					Boolean(order) &&
					(order?.lineItems ?? []).every(
						(item) => (item.refundableQuantity ?? 0) <= 0,
					),
				alreadyExecuted: Boolean(executed),
				actionType: pending?.type ?? null,
				quantities,
			},
			kind,
		);
		const named = namedUnitsForRemark(order?.lineItems ?? [], quantities ?? []);
		const payloadRecord =
			payload && typeof payload === "object" && !Array.isArray(payload)
				? (payload as Record<string, unknown>)
				: {};
		const computedAmount = valueFromUnitSelections(
			order?.lineItems ?? [],
			quantities ?? [],
		);
		const amount =
			kind === "issue_refund"
				? typeof payloadRecord.refundAmount === "number"
					? payloadRecord.refundAmount
					: computedAmount || null
				: null;
		const guardrailNote =
			!skipReason && pending
				? await confirmGuardrailBlock(ticketId, kind, payloadRecord)
				: null;
		rows.push({
			ticketId,
			ticketNumber: formatTicketNumber(ticketId),
			customer: ticket.customerName || ticket.customerEmail,
			order: order?.orderName ?? ticket.orderId,
			action: kind,
			units: formatUnitRemark(kind === "issue_refund" ? "refund" : "replace", named),
			amountLabel: amount != null ? `$${amount.toFixed(2)}` : null,
			skipReason,
			guardrailNote,
		});
	}
	return rows;
}
