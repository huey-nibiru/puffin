"use server";

import { revalidateTicketView } from "../_shared/ticket-read-cache";
import { assertTicketEditor } from "../_shared/require-ticket-editor";
import { writeTicketRemark } from "./write-ticket-remark";

export type AddTicketRemarkResult =
	| { ok: true }
	| { ok: false; error: string };

export async function addTicketRemark(
	ticketId: string,
	body: string,
): Promise<AddTicketRemarkResult> {
	const text = body.trim();
	if (!ticketId) {
		return { ok: false, error: "Ticket not found." };
	}
	if (!text) {
		return { ok: false, error: "Write a remark before adding it." };
	}

	const access = await assertTicketEditor(ticketId);
	if (!access.ok) return access;

	const wrote = await writeTicketRemark(ticketId, access.session.user.id, text);
	if (!wrote) {
		return { ok: false, error: "Ticket not found." };
	}

	revalidateTicketView(ticketId);
	return { ok: true };
}
