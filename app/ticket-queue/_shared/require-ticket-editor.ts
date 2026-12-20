import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { canEditTicket } from "./can-edit-ticket";

type TicketEditorSession = {
	user: { id: string };
	role: "admin" | "agent" | null;
	activeWorkspaceId: string;
};

type LoadedTicket = {
	id: string;
	status: string;
	assignedTo: string | null;
};

export async function requireTicketEditor(
	ticketId: string,
	options?: { allowArchived?: boolean },
): Promise<{
	ticket: LoadedTicket;
	session: TicketEditorSession;
}> {
	const session = await auth();
	if (!session?.shopConnected || !session.user?.id || !session.activeWorkspaceId) {
		throw new Error("Connect a Shopify store in Settings before using this.");
	}

	const [ticket] = await db
		.select({
			id: tickets.id,
			status: tickets.status,
			assignedTo: tickets.assignedTo,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		throw new Error("Ticket not found");
	}
	if (ticket.status === "closed") {
		throw new Error("This ticket is closed.");
	}
	if (
		!options?.allowArchived &&
		(ticket.status === "spam" || ticket.status === "trash")
	) {
		throw new Error("This ticket cannot be updated");
	}
	if (
		!canEditTicket({
			assignedToId: ticket.assignedTo,
			userId: session.user.id,
			role: session.role,
		})
	) {
		throw new Error(
			ticket.assignedTo
				? "Only the assigned agent or an admin can change this ticket."
				: "Assign this ticket before making changes.",
		);
	}

	return {
		ticket,
		session: {
			user: { id: session.user.id },
			role: session.role,
			activeWorkspaceId: session.activeWorkspaceId,
		},
	};
}

export async function assertTicketEditor(
	ticketId: string,
	options?: { allowArchived?: boolean },
): Promise<
	| { ok: true; ticket: LoadedTicket; session: TicketEditorSession }
	| { ok: false; error: string }
> {
	try {
		return { ok: true, ...(await requireTicketEditor(ticketId, options)) };
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unauthorized";
		if (message === "Unauthorized") throw error;
		return { ok: false, error: message };
	}
}
