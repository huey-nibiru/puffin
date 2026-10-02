"use server";

import { eq } from "drizzle-orm";
import { revalidateTicketView } from "./ticket-read-cache";
import { db } from "@/db";
import { auditLog, tickets, users } from "@/db/schema";
import { decrementOpenClaimed, incrementOpenClaimed, recordTicketClosed } from "@/lib/agent-kpis";
import { formatAssigneeName, formatRemarkTimestamp } from "./format";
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

const REMARKS = {
	snoozed: "Snoozed this ticket.",
	spam: "Marked this ticket as spam.",
	trash: "Moved this ticket to trash.",
} as const;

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

	const [[ticket], [author]] = await Promise.all([
		db
			.select({
				id: tickets.id,
				status: tickets.status,
				openedAt: tickets.openedAt,
				assignedTo: tickets.assignedTo,
			})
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
	if (ticket.status === status) {
		revalidateTicketView(ticketId);
		return { ok: true };
	}

	const shouldUnassign =
		status === "snoozed" || status === "spam" || status === "trash";
	const closerId = access.session.user.id;
	const nextAssignee =
		status === "closed" ? closerId : shouldUnassign ? null : ticket.assignedTo;

	const now = new Date();
	await db
		.update(tickets)
		.set({
			status,
			updatedAt: now,
			...(status === "closed" ? { resolvedAt: now } : {}),
			...(status === "open" ? { resolvedAt: null } : {}),
			...(status === "closed" || shouldUnassign
				? { assignedTo: nextAssignee }
				: {}),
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

	const agentName = author ? formatAssigneeName(author) : "An agent";
	const remark =
		status === "open"
			? `${agentName} opened ticket at ${formatRemarkTimestamp(now)}.`
			: status === "closed"
				? `${agentName} closed ticket at ${formatRemarkTimestamp(now)}.`
				: REMARKS[status];
	await writeTicketRemark(ticketId, access.session.user.id, remark, now);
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
			assignedTo: nextAssignee,
		},
	});

	revalidateTicketView(ticketId);
	return { ok: true };
}
