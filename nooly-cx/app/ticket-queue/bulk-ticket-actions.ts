"use server";

import { revalidatePath } from "next/cache";
import { assignTicket } from "./assign-ticket";
import {
	setTicketStatus,
	type TicketStatusAction,
} from "./update-ticket-status";

const TICKET_UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BATCH = 100;

const STATUSES = ["open", "snoozed", "closed", "spam", "trash"] as const;

export type BulkTicketResult = {
	ok: boolean;
	updated: number;
	failed: number;
	error: string | null;
};

function ticketIds(ids: string[]): string[] {
	return [...new Set(ids.filter((id) => TICKET_UUID_RE.test(id)))].slice(0, MAX_BATCH);
}

export async function bulkAssignTickets(
	ids: string[],
	userId: string | null,
): Promise<BulkTicketResult> {
	const tickets = ticketIds(ids);
	if (tickets.length === 0) {
		return { ok: false, updated: 0, failed: 0, error: "Select a ticket first." };
	}
	if (userId !== null && !TICKET_UUID_RE.test(userId)) {
		return { ok: false, updated: 0, failed: 0, error: "That teammate can't be assigned." };
	}

	let updated = 0;
	let error: string | null = null;
	for (const ticketId of tickets) {
		const result = await assignTicket(ticketId, userId);
		if (result.ok) updated += 1;
		else if (!error) error = result.error;
	}
	revalidatePath("/main");
	return {
		ok: updated > 0,
		updated,
		failed: tickets.length - updated,
		error,
	};
}

export async function bulkSetTicketStatus(
	ids: string[],
	status: string,
): Promise<BulkTicketResult> {
	const tickets = ticketIds(ids);
	if (tickets.length === 0) {
		return { ok: false, updated: 0, failed: 0, error: "Select a ticket first." };
	}
	if (!(STATUSES as readonly string[]).includes(status)) {
		return { ok: false, updated: 0, failed: 0, error: "That status is not available." };
	}

	let updated = 0;
	let error: string | null = null;
	for (const ticketId of tickets) {
		const result = await setTicketStatus(ticketId, status as TicketStatusAction);
		if (result.ok) updated += 1;
		else if (!error) error = result.error;
	}
	revalidatePath("/main");
	return {
		ok: updated > 0,
		updated,
		failed: tickets.length - updated,
		error,
	};
}
