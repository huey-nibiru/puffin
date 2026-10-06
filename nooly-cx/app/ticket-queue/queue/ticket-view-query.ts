import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { tickets } from "@/db/schema";
import type { TicketViewFilter } from "./ticket-view-filters";

/** SQL predicate for a saved sidebar view. `me` is resolved by the caller. */
export function ticketViewWhere(
	filter: TicketViewFilter,
	currentUserId: string | null,
): SQL {
	const conditions: SQL[] = [];

	if (filter.status !== "any") {
		conditions.push(eq(tickets.status, filter.status));
	}
	if (filter.priority !== "any") {
		conditions.push(eq(tickets.priority, filter.priority));
	}
	if (filter.category !== "any") {
		conditions.push(eq(tickets.category, filter.category));
	}
	if (filter.assigned_to === "unassigned") {
		conditions.push(isNull(tickets.assignedTo));
	} else if (filter.assigned_to === "me") {
		if (!currentUserId) return sql`false`;
		conditions.push(eq(tickets.assignedTo, currentUserId));
	} else if (filter.assigned_to !== "any") {
		conditions.push(eq(tickets.assignedTo, filter.assigned_to));
	}

	if (conditions.length === 0) return sql`true`;
	return and(...conditions) ?? sql`true`;
}
