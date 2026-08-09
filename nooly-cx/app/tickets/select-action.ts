"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { actions, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { isActionType, type ActionType } from "./action-types";

export async function selectTicketAction(
	ticketId: string,
	actionType: ActionType,
) {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}

	if (!isActionType(actionType)) {
		throw new Error("Invalid action type");
	}

	const [ticket] = await db
		.select({ id: tickets.id, status: tickets.status })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		throw new Error("Ticket not found");
	}

	const [pendingAction] = await db
		.select({ id: actions.id })
		.from(actions)
		.where(
			and(
				eq(actions.ticketId, ticketId),
				eq(actions.status, "pending_approval"),
			),
		)
		.limit(1);

	const now = new Date();

	if (pendingAction) {
		await db
			.update(actions)
			.set({ type: actionType, updatedAt: now })
			.where(eq(actions.id, pendingAction.id));
	} else {
		await db.insert(actions).values({
			ticketId,
			type: actionType,
			status: "pending_approval",
		});
	}

	if (ticket.status === "new" || ticket.status === "analyzing") {
		await db
			.update(tickets)
			.set({ status: "awaiting_approval", updatedAt: now })
			.where(eq(tickets.id, ticketId));
	}

	revalidatePath("/main");
}
