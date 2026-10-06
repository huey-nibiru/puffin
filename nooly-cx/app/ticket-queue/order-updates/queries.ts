import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { orderUpdates } from "@/db/schema";
import { shopifyAdminOrderUrl } from "@/app/ticket-queue/_shared/shopify-order";
import type { OrderUpdateListItem } from "./types";

export type { OrderUpdateListItem } from "./types";
export { TYPE_LABELS } from "./types";

export const getOrderUpdateCount = cache(async (): Promise<number> => {
	const [row] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(orderUpdates)
		.where(eq(orderUpdates.status, "new"));
	return row?.count ?? 0;
});

export const listOrderUpdates = cache(
	async (): Promise<OrderUpdateListItem[]> => {
		const rows = await db
			.select({
				id: orderUpdates.id,
				type: orderUpdates.type,
				status: orderUpdates.status,
				orderId: orderUpdates.orderId,
				orderName: orderUpdates.orderName,
				customerEmail: orderUpdates.customerEmail,
				customerName: orderUpdates.customerName,
				summary: orderUpdates.summary,
				ticketId: orderUpdates.ticketId,
				createdAt: orderUpdates.createdAt,
			})
			.from(orderUpdates)
			.where(inArray(orderUpdates.status, ["new", "ticketed"]))
			.orderBy(
				sql`case when ${orderUpdates.status} = 'new' then 0 else 1 end`,
				desc(orderUpdates.createdAt),
			)
			.limit(100);

		return rows.map((row) => ({
			id: row.id,
			type: row.type,
			status: row.status,
			orderId: row.orderId,
			orderName: row.orderName,
			customerEmail: row.customerEmail,
			customerName: row.customerName,
			summary: row.summary,
			ticketId: row.ticketId,
			ticketNumber: row.ticketId
				? `NOOLY-CX-${row.ticketId.slice(0, 5)}`
				: null,
			adminUrl: row.orderId ? shopifyAdminOrderUrl(row.orderId) : null,
			createdAt: row.createdAt.toISOString(),
		}));
	},
);

export async function getOrderUpdateById(id: string) {
	const [row] = await db
		.select()
		.from(orderUpdates)
		.where(eq(orderUpdates.id, id))
		.limit(1);
	return row ?? null;
}

export async function markOrderUpdateTicketed(
	updateId: string,
	ticketId: string,
) {
	await db
		.update(orderUpdates)
		.set({
			status: "ticketed",
			ticketId,
			updatedAt: new Date(),
		})
		.where(
			and(eq(orderUpdates.id, updateId), eq(orderUpdates.status, "new")),
		);
}
