import { db } from "@/db";
import type { Action, Ticket } from "@/db/schema";
import type { ActionType } from "./action-types";

export type TicketListItem = {
	id: string;
	customerName: string | null;
	customerEmail: string;
	subject: string | null;
	status: Ticket["status"];
	receivedAt: string;
	selectedActionType: ActionType | null;
};

function pickSelectedAction(actions: Action[]): ActionType | null {
	const pending = actions.find((action) => action.status === "pending_approval");
	const selected = pending ?? actions[0];
	return selected?.type ?? null;
}

export async function getTicketsForList(): Promise<TicketListItem[]> {
	const rows = await db.query.tickets.findMany({
		orderBy: (tickets, { desc }) => [desc(tickets.receivedAt)],
		with: {
			actions: {
				orderBy: (actions, { desc }) => [desc(actions.createdAt)],
			},
		},
	});

	return rows.map((ticket) => ({
		id: ticket.id,
		customerName: ticket.customerName,
		customerEmail: ticket.customerEmail,
		subject: ticket.subject,
		status: ticket.status,
		receivedAt: ticket.receivedAt.toISOString(),
		selectedActionType: pickSelectedAction(ticket.actions),
	}));
}
