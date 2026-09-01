"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { appendTicketRemark } from "./remarks";
import { assertTicketEditor } from "./require-ticket-editor";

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

	const [ticket] = await db
		.select({ id: tickets.id, remarks: tickets.remarks })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}

	const now = new Date();
	await db
		.update(tickets)
		.set({
			remarks: appendTicketRemark(ticket.remarks, text, now),
			updatedAt: now,
		})
		.where(eq(tickets.id, ticketId));

	revalidatePath("/main");
	return { ok: true };
}
