"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { auditLog, tickets } from "@/db/schema";
import { decrementOpenClaimed, incrementOpenClaimed, recordTicketClosed } from "@/lib/agent-kpis";
import { assertTicketEditor } from "./require-ticket-editor";
import { writeTicketRemark } from "./write-ticket-remark";

const TICKET_STATUS_ACTIONS = [
	"open",
	"snoozed",
	"spam",
	"closed",
	"trash",
] as const;
export type TicketStatusAction = (typeof TICKET_STATUS_ACTIONS)[number];

export type SetTicketStatusResult =
	| { ok: true }
	| { ok: false; error: string };

const REMARKS: Record<TicketStatusAction, string> = {
	open: "Reopened this ticket.",
	snoozed: "Snoozed this ticket.",
	spam: "Marked this ticket as spam.",
	closed: "Closed this ticket.",
	trash: "Moved this ticket to trash.",
};

const AUDIT_EVENTS: Record<TicketStatusAction, string> = {
	open: "ticket.reopened",
	snoozed: "ticket.snoozed",
	spam: "ticket.marked_spam",
	closed: "ticket.closed",
	trash: "ticket.trashed",
};

function isTicketStatusAction(value: string): value is TicketStatusAction {
	return (TICKET_STATUS_ACTIONS as readonly string[]).includes(value);
}

export async function setTicketStatus(
	ticketId: string,
	status: TicketStatusAction,
): Promise<SetTicketStatusResult> {
	if (!ticketId || !isTicketStatusAction(status)) {
		return { ok: false, error: "Ticket not found." };
	}

	const access = await assertTicketEditor(ticketId, {
		allowArchived: status === "open",
	});
	if (!access.ok) return access;

	const [ticket] = await db
		.select({
			id: tickets.id,
			status: tickets.status,
			openedAt: tickets.openedAt,
			assignedTo: tickets.assignedTo,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}
	if (ticket.status === status) {
		revalidatePath("/main");
		return { ok: true };
	}

	const shouldUnassign =
		status === "snoozed" ||
		status === "spam" ||
		status === "closed" ||
		status === "trash";

	const now = new Date();
	await db
		.update(tickets)
		.set({
			status,
			updatedAt: now,
			...(status === "closed" ? { resolvedAt: now } : {}),
			...(status === "open" ? { resolvedAt: null } : {}),
			...(shouldUnassign ? { assignedTo: null } : {}),
		})
		.where(eq(tickets.id, ticketId));

	if (status === "closed" && ticket.status !== "closed" && ticket.assignedTo) {
		await recordTicketClosed(ticket.assignedTo, ticket.openedAt, now);
	}
	if (
		status === "open" &&
		ticket.assignedTo &&
		(ticket.status === "closed" ||
			ticket.status === "spam" ||
			ticket.status === "trash")
	) {
		await incrementOpenClaimed(ticket.assignedTo);
	}
	if (
		(status === "spam" || status === "trash" || status === "snoozed") &&
		ticket.assignedTo &&
		ticket.status !== "closed" &&
		ticket.status !== "spam" &&
		ticket.status !== "trash"
	) {
		await decrementOpenClaimed(ticket.assignedTo);
	}

	await writeTicketRemark(
		ticketId,
		access.session.user.id,
		REMARKS[status],
		now,
	);
	await db.insert(auditLog).values({
		entityType: "ticket",
		entityId: ticketId,
		event: AUDIT_EVENTS[status],
		actorType: "user",
		actorId: access.session.user.id,
		metadata: {
			status,
			previousStatus: ticket.status,
			previousAssignedTo: ticket.assignedTo,
			assignedTo: shouldUnassign ? null : ticket.assignedTo,
		},
	});

	revalidatePath("/main");
	return { ok: true };
}
