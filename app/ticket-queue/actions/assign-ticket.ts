"use server";

import { eq } from "drizzle-orm";
import { revalidateTicketView } from "../_shared/ticket-read-cache";
import { db } from "@/db";
import { auditLog, tickets, users } from "@/db/schema";
import {
	decrementOpenClaimed,
	incrementOpenClaimed,
} from "@/lib/agent-kpis";
import { auth } from "@/lib/auth";

export type AssignTicketResult =
	| { ok: true }
	| { ok: false; error: string };

async function requireSession() {
	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	return session;
}

function canChangeAssignee(
	assignedTo: string | null,
	actorId: string,
	role: "admin" | "agent" | null,
): boolean {
	if (!assignedTo) return true;
	return assignedTo === actorId || role === "admin";
}

async function setTicketAssignee(
	ticketId: string,
	userId: string | null,
	actorId: string,
	role: "admin" | "agent" | null,
): Promise<AssignTicketResult> {
	if (!ticketId) {
		return { ok: false, error: "Ticket not found." };
	}

	const [ticket] = await db
		.select({ id: tickets.id, assignedTo: tickets.assignedTo })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}
	if (!canChangeAssignee(ticket.assignedTo, actorId, role)) {
		return {
			ok: false,
			error: "Only the assigned agent or an admin can reassign this ticket.",
		};
	}

	if (userId) {
		const [user] = await db
			.select({ id: users.id, status: users.status })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		if (!user || user.status === "revoked") {
			return { ok: false, error: "That teammate can't be assigned." };
		}
	}

	const previousAssignee = ticket.assignedTo;
	const nextAssignee = userId;
	if (previousAssignee === nextAssignee) {
		revalidateTicketView(ticketId);
		return { ok: true };
	}

	const now = new Date();
	await db
		.update(tickets)
		.set({ assignedTo: nextAssignee, updatedAt: now })
		.where(eq(tickets.id, ticketId));

	if (previousAssignee) {
		await decrementOpenClaimed(previousAssignee);
	}
	if (nextAssignee) {
		await incrementOpenClaimed(nextAssignee);
	}

	await db.insert(auditLog).values({
		entityType: "ticket",
		entityId: ticketId,
		event: nextAssignee ? "ticket.assigned" : "ticket.unassigned",
		actorType: "user",
		actorId,
		metadata: { assignedTo: nextAssignee },
	});

	revalidateTicketView(ticketId);
	return { ok: true };
}

export async function assignTicket(
	ticketId: string,
	userId: string | null,
): Promise<AssignTicketResult> {
	const session = await requireSession();
	return setTicketAssignee(ticketId, userId, session.user.id, session.role);
}

export async function assignTicketToSelf(
	ticketId: string,
): Promise<AssignTicketResult> {
	const session = await requireSession();
	return setTicketAssignee(
		ticketId,
		session.user.id,
		session.user.id,
		session.role,
	);
}
