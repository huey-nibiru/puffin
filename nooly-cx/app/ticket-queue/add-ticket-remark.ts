"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { tickets, users } from "@/db/schema";
import { formatAssigneeName } from "./format";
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

	const [[ticket], [author]] = await Promise.all([
		db
			.select({ id: tickets.id, remarks: tickets.remarks })
			.from(tickets)
			.where(eq(tickets.id, ticketId))
			.limit(1),
		db
			.select({ name: users.name, email: users.email })
			.from(users)
			.where(eq(users.id, access.session.user.id))
			.limit(1),
	]);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}

	const authorName = author ? formatAssigneeName(author) : null;
	const now = new Date();
	await db
		.update(tickets)
		.set({
			remarks: appendTicketRemark(ticket.remarks, text, now, authorName),
			updatedAt: now,
		})
		.where(eq(tickets.id, ticketId));

	revalidatePath("/main");
	return { ok: true };
}
