"use server";

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { isTicketViewFilter, type TicketViewFilter } from "./ticket-view-filters";
import { ticketViewWhere } from "./ticket-view-query";

export async function countTicketsForView(
	filter: TicketViewFilter,
): Promise<number> {
	const session = await auth();
	if (!session?.shopConnected) {
		throw new Error("Unauthorized");
	}
	if (!isTicketViewFilter(filter)) {
		throw new Error("Invalid view");
	}

	const currentUserId =
		filter.assigned_to === "me" ? (session.user?.id ?? null) : null;
	if (filter.assigned_to === "me" && !currentUserId) return 0;

	const [row] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(tickets)
		.where(ticketViewWhere(filter, currentUserId));

	return row?.count ?? 0;
}
