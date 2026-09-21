"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { auditLog, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { findOrdersByEmail, getOrderById } from "@/lib/shopify/orders";
import { shopifyAdminOrderUrl } from "./shopify-order";
import { assertTicketEditor } from "./require-ticket-editor";
import { writeTicketRemark } from "./write-ticket-remark";
import type { CustomerRecentOrder } from "./queue-types";

export type LinkTicketOrderResult =
	| { ok: true }
	| { ok: false; error: string };

export type SearchOrdersByEmailResult =
	| { ok: true; orders: CustomerRecentOrder[] }
	| { ok: false; error: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function searchOrdersByEmail(
	email: string,
): Promise<SearchOrdersByEmailResult> {
	const session = await auth();
	if (!session?.hasAccess) {
		throw new Error("Unauthorized");
	}

	const trimmed = email.trim().toLowerCase();
	if (!trimmed || !EMAIL_PATTERN.test(trimmed)) {
		return { ok: false, error: "Enter a valid email." };
	}

	try {
		const orders = await findOrdersByEmail(trimmed, {
			first: 20,
			detail: "history",
		});
		return {
			ok: true,
			orders: orders.map((order) => {
				const total = Number(order.total ?? 0);
				return {
					id: order.shopifyOrderId,
					name: order.orderName,
					createdAt: order.shopifyCreatedAt.toISOString(),
					total: Number.isFinite(total) ? total : 0,
					fulfillmentStatus: order.fulfillmentStatus,
					cancelled: Boolean(order.cancelledAt),
					isCurrent: false,
					adminUrl: shopifyAdminOrderUrl(order.shopifyOrderId),
				};
			}),
		};
	} catch {
		return { ok: false, error: "Couldn't search Shopify orders." };
	}
}

export async function linkTicketOrder(
	ticketId: string,
	orderId: string | null,
): Promise<LinkTicketOrderResult> {
	if (!ticketId) {
		return { ok: false, error: "Ticket not found." };
	}

	const access = await assertTicketEditor(ticketId);
	if (!access.ok) return access;

	const nextOrderId = orderId?.trim() || null;
	if (nextOrderId) {
		const order = await getOrderById(nextOrderId).catch(() => null);
		if (!order) {
			return { ok: false, error: "That Shopify order couldn't be found." };
		}
	}

	const [ticket] = await db
		.select({ id: tickets.id, orderId: tickets.orderId })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}
	if ((ticket.orderId ?? null) === nextOrderId) {
		revalidatePath("/main");
		return { ok: true };
	}

	const now = new Date();
	await db
		.update(tickets)
		.set({
			orderId: nextOrderId,
			orderMatchConfidence: nextOrderId ? "1.000" : null,
			updatedAt: now,
		})
		.where(eq(tickets.id, ticketId));

	await writeTicketRemark(
		ticketId,
		access.session.user.id,
		nextOrderId
			? `Linked Shopify order ${nextOrderId}.`
			: "Removed the linked Shopify order.",
		now,
	);
	await db.insert(auditLog).values({
		entityType: "ticket",
		entityId: ticketId,
		event: nextOrderId ? "ticket.order_linked" : "ticket.order_unlinked",
		actorType: "user",
		actorId: access.session.user.id,
		metadata: {
			orderId: nextOrderId,
			previousOrderId: ticket.orderId,
		},
	});

	revalidatePath("/main");
	return { ok: true };
}
