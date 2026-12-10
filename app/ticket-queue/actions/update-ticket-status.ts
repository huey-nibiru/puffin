"use server";

import { eq } from "drizzle-orm";
import { revalidateTicketView } from "../_shared/ticket-read-cache";
import { db } from "@/db";
import { auditLog, tickets, users } from "@/db/schema";
import { auth } from "@/lib/auth";
import { decrementOpenClaimed, incrementOpenClaimed, recordTicketClosed } from "@/lib/agent-kpis";
import { markGmailThreadRead } from "@/lib/gmail/mark-read";
import { canChangeTicketStatus } from "../_shared/can-edit-ticket";
import { formatAssigneeName, formatRemarkTimestamp } from "../_shared/format";
import { writeTicketRemark } from "./write-ticket-remark";
import { reassignReopenedTicket, scheduleInboxCsat } from "@/lib/inboxes/runtime";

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

	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	const actorId = session.user.id;

	const [[ticket], [author]] = await Promise.all([
		db
			.select({
				id: tickets.id,
				status: tickets.status,
				openedAt: tickets.openedAt,
				assignedTo: tickets.assignedTo,
				gmailThreadId: tickets.gmailThreadId,
				workspaceId: tickets.workspaceId,
				customerEmail: tickets.customerEmail,
			})
			.from(tickets)
			.where(eq(tickets.id, ticketId))
			.limit(1),
		db
			.select({ name: users.name, email: users.email })
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1),
	]);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}
	if (
		status !== "open" &&
		(ticket.status === "spam" || ticket.status === "trash")
	) {
		return { ok: false, error: "This ticket cannot be updated" };
	}
	if (
		!canChangeTicketStatus({
			assignedToId: ticket.assignedTo,
			userId: actorId,
			role: session.role,
		})
	) {
		return {
			ok: false,
			error: ticket.assignedTo
				? "Only the assigned agent or an admin can change this ticket."
				: "You do not have permission to change this ticket.",
		};
	}
	if (ticket.status === status) {
		revalidateTicketView(ticketId);
		return { ok: true };
	}

	const shouldUnassign =
		status === "snoozed" || status === "spam" || status === "trash";
	const closerId = actorId;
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

	if (status === "spam") {
		await markGmailThreadRead(ticket.gmailThreadId);
	}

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
	await writeTicketRemark(ticketId, actorId, remark, now);
	await db.insert(auditLog).values({
		entityType: "ticket",
		entityId: ticketId,
		event: AUDIT_EVENTS[status],
		actorType: "user",
		actorId,
		metadata: {
			status,
			previousStatus: ticket.status,
			previousAssignedTo: ticket.assignedTo,
			assignedTo: nextAssignee,
		},
	});

	if (status === "closed") {
		await scheduleInboxCsat({
			ticketId,
			workspaceId: ticket.workspaceId,
			customerEmail: ticket.customerEmail,
		});
	}
	if (status === "open" && ticket.status === "closed") {
		await reassignReopenedTicket({
			ticketId,
			workspaceId: ticket.workspaceId,
			assigneeId: ticket.assignedTo,
		});
	}

	revalidateTicketView(ticketId);
	return { ok: true };
}
