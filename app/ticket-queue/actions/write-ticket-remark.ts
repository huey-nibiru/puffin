import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets, users } from "@/db/schema";
import { formatAssigneeName } from "../_shared/format";
import { appendTicketRemark } from "../_shared/remarks";

/** Append an internal remark. Callers are responsible for auth and revalidation. */
export async function writeTicketRemark(
	ticketId: string,
	userId: string,
	body: string,
	at: Date = new Date(),
): Promise<boolean> {
	const text = body.trim();
	if (!ticketId || !text) return false;

	const [[ticket], [author]] = await Promise.all([
		db
			.select({ remarks: tickets.remarks })
			.from(tickets)
			.where(eq(tickets.id, ticketId))
			.limit(1),
		db
			.select({ name: users.name, email: users.email })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1),
	]);
	if (!ticket) return false;

	const authorName = author ? formatAssigneeName(author) : null;
	await db
		.update(tickets)
		.set({
			remarks: appendTicketRemark(ticket.remarks, text, at, authorName),
			updatedAt: at,
		})
		.where(eq(tickets.id, ticketId));
	return true;
}
