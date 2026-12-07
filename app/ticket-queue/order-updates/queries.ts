import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { orderUpdates } from "@/db/schema";
import { shopifyAdminOrderUrl } from "@/app/ticket-queue/_shared/shopify-admin-url";
import { formatTicketNumber } from "@/lib/workspace";
import {
	DEFAULT_WORKFLOW_LIST_QUERY,
	type WorkflowListQuery,
} from "./list-params";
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

const orderNumber = sql<number>`coalesce(nullif(regexp_replace(${orderUpdates.orderName}, '\\D', '', 'g'), '')::int, 0)`;

export const listOrderUpdates = cache(
	async (
		query: WorkflowListQuery = DEFAULT_WORKFLOW_LIST_QUERY,
	): Promise<OrderUpdateListItem[]> => {
		const conditions: SQL[] = [];
		if (query.status === "active") {
			conditions.push(inArray(orderUpdates.status, ["new", "ticketed"]));
		} else if (query.status !== "all") {
			conditions.push(eq(orderUpdates.status, query.status));
		}
		if (query.type !== "any") {
			conditions.push(eq(orderUpdates.type, query.type));
		}
		if (query.match === "matched") {
			conditions.push(sql`${orderUpdates.orderId} is not null`);
		} else if (query.match === "unmatched") {
			conditions.push(sql`${orderUpdates.orderId} is null`);
		}

		const orderBy =
			query.sort === "oldest"
				? [asc(orderUpdates.createdAt)]
				: query.sort === "order-desc"
					? [desc(orderNumber), desc(orderUpdates.createdAt)]
					: query.sort === "order-asc"
						? [asc(orderNumber), asc(orderUpdates.createdAt)]
						: query.status === "active"
							? [
									sql`case when ${orderUpdates.status} = 'new' then 0 else 1 end`,
									desc(orderUpdates.createdAt),
								]
							: [desc(orderUpdates.createdAt)];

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
			.where(conditions.length > 0 ? and(...conditions) : undefined)
			.orderBy(...orderBy)
			.limit(200);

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
			ticketNumber: row.ticketId ? formatTicketNumber(row.ticketId) : null,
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
		.where(and(eq(orderUpdates.id, updateId), eq(orderUpdates.status, "new")));
}
