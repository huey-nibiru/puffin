"use server";

import { eq } from "drizzle-orm";
import { revalidateTicketView } from "../_shared/ticket-read-cache";
import { db } from "@/db";
import { auditLog, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { findCustomerByEmail } from "@/lib/shopify/customers";
import {
	findOrderIdsByNumber,
	findOrdersByEmail,
	getOrderById,
	type ShopifyOrder,
} from "@/lib/shopify/orders";
import { shopifyAdminOrderUrl } from "../_shared/shopify-admin-url";
import { assertTicketEditor } from "../_shared/require-ticket-editor";
import { writeTicketRemark } from "./write-ticket-remark";
import type { CustomerRecentOrder } from "../_shared/queue-types";

export type LinkTicketOrderResult =
	| { ok: true }
	| { ok: false; error: string };

export type SearchedCustomer = {
	email: string;
	name: string | null;
	found: boolean;
};

export type SearchOrdersByEmailResult =
	| {
			ok: true;
			orders: CustomerRecentOrder[];
			customer: SearchedCustomer;
			matchedBy: "email" | "order";
	  }
	| { ok: false; error: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(email: string | null | undefined): string | null {
	const trimmed = email?.trim().toLowerCase() ?? "";
	if (!trimmed || !EMAIL_PATTERN.test(trimmed)) return null;
	return trimmed;
}

function orderNumberFromQuery(value: string): string | null {
	const normalized = value.trim().replace(/^#/, "").replace(/\s+/g, "");
	if (!/^\d+$/.test(normalized)) return null;
	return normalized;
}

function toRecentOrder(order: ShopifyOrder): CustomerRecentOrder {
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
		email: order.email || null,
	};
}

export async function searchOrdersByEmail(
	email: string,
): Promise<SearchOrdersByEmailResult> {
	const session = await auth();
	if (!session?.shopConnected) {
		throw new Error("Unauthorized");
	}

	const trimmed = normalizeEmail(email);
	if (!trimmed) {
		return { ok: false, error: "Enter a valid email." };
	}

	try {
		const [orders, shopifyCustomer] = await Promise.all([
			findOrdersByEmail(trimmed, {
				first: 20,
				detail: "history",
			}),
			findCustomerByEmail(trimmed).catch(() => null),
		]);
		return {
			ok: true,
			matchedBy: "email",
			customer: {
				email: trimmed,
				name:
					[shopifyCustomer?.firstName, shopifyCustomer?.lastName]
						.filter(Boolean)
						.join(" ") ||
					shopifyCustomer?.displayName ||
					null,
				found: Boolean(shopifyCustomer),
			},
			orders: orders.map(toRecentOrder),
		};
	} catch {
		return { ok: false, error: "Couldn't search Shopify orders." };
	}
}

async function searchOrdersByNumber(
	orderNumber: string,
): Promise<SearchOrdersByEmailResult> {
	try {
		const ids = await findOrderIdsByNumber(orderNumber);
		const loaded = await Promise.all(
			ids.map((id) => getOrderById(id).catch(() => null)),
		);
		const orders = loaded.filter((order): order is ShopifyOrder =>
			Boolean(order),
		);
		const email = normalizeEmail(orders[0]?.email);
		return {
			ok: true,
			matchedBy: "order",
			customer: {
				email: email ?? "",
				name: null,
				found: Boolean(email),
			},
			orders: orders.map(toRecentOrder),
		};
	} catch {
		return { ok: false, error: "Couldn't search Shopify orders." };
	}
}

/** Email finds that customer's orders. A number like 1042 or #1042 finds that order. */
export async function searchOrdersForLink(
	query: string,
): Promise<SearchOrdersByEmailResult> {
	const session = await auth();
	if (!session?.shopConnected) {
		throw new Error("Unauthorized");
	}

	const orderNumber = orderNumberFromQuery(query);
	if (orderNumber) return searchOrdersByNumber(orderNumber);
	return searchOrdersByEmail(query);
}

export async function linkTicketCustomer(
	ticketId: string,
	customerEmail: string,
): Promise<LinkTicketOrderResult> {
	if (!ticketId) {
		return { ok: false, error: "Ticket not found." };
	}

	const access = await assertTicketEditor(ticketId);
	if (!access.ok) return access;

	const nextEmail = normalizeEmail(customerEmail);
	if (!nextEmail) {
		return { ok: false, error: "Enter a valid email." };
	}

	const [ticket] = await db
		.select({
			id: tickets.id,
			shopifyCustomerEmail: tickets.shopifyCustomerEmail,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}

	const previousEmail = ticket.shopifyCustomerEmail?.trim().toLowerCase() ?? null;
	if (previousEmail === nextEmail) {
		revalidateTicketView(ticketId);
		return { ok: true };
	}

	const now = new Date();
	await db
		.update(tickets)
		.set({
			shopifyCustomerEmail: nextEmail,
			updatedAt: now,
		})
		.where(eq(tickets.id, ticketId));

	await writeTicketRemark(
		ticketId,
		access.session.user.id,
		`Linked customer profile ${nextEmail}.`,
		now,
	);
	await db.insert(auditLog).values({
		entityType: "ticket",
		entityId: ticketId,
		event: "ticket.customer_linked",
		actorType: "user",
		actorId: access.session.user.id,
		metadata: {
			shopifyCustomerEmail: nextEmail,
			previousShopifyCustomerEmail: previousEmail,
		},
	});

	revalidateTicketView(ticketId);
	return { ok: true };
}

export async function linkTicketOrder(
	ticketId: string,
	orderId: string | null,
	customerEmail?: string | null,
): Promise<LinkTicketOrderResult> {
	if (!ticketId) {
		return { ok: false, error: "Ticket not found." };
	}

	const access = await assertTicketEditor(ticketId);
	if (!access.ok) return access;

	const nextOrderId = orderId?.trim() || null;
	let orderEmail: string | null = null;
	let linkedOrderName: string | null = null;
	if (nextOrderId) {
		const order = await getOrderById(nextOrderId).catch(() => null);
		if (!order) {
			return { ok: false, error: "That Shopify order couldn't be found." };
		}
		orderEmail = normalizeEmail(order.email);
		linkedOrderName = order.orderName;
	}

	const [ticket] = await db
		.select({
			id: tickets.id,
			orderId: tickets.orderId,
			shopifyCustomerEmail: tickets.shopifyCustomerEmail,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}

	const nextProfileEmail =
		orderEmail ?? normalizeEmail(customerEmail) ?? ticket.shopifyCustomerEmail;
	const orderUnchanged = (ticket.orderId ?? null) === nextOrderId;
	const profileUnchanged =
		(ticket.shopifyCustomerEmail?.trim().toLowerCase() ?? null) ===
		(nextProfileEmail?.trim().toLowerCase() ?? null);
	if (orderUnchanged && profileUnchanged) {
		revalidateTicketView(ticketId);
		return { ok: true };
	}

	const now = new Date();
	await db
		.update(tickets)
		.set({
			orderId: nextOrderId,
			orderMatchConfidence: nextOrderId ? "1.000" : null,
			shopifyCustomerEmail: nextProfileEmail,
			updatedAt: now,
		})
		.where(eq(tickets.id, ticketId));

	if (!orderUnchanged) {
		await writeTicketRemark(
			ticketId,
			access.session.user.id,
			nextOrderId
				? `Linked Shopify order ${linkedOrderName ?? nextOrderId}.`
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
				shopifyCustomerEmail: nextProfileEmail,
			},
		});
	} else if (!profileUnchanged && nextProfileEmail) {
		await writeTicketRemark(
			ticketId,
			access.session.user.id,
			`Linked customer profile ${nextProfileEmail}.`,
			now,
		);
		await db.insert(auditLog).values({
			entityType: "ticket",
			entityId: ticketId,
			event: "ticket.customer_linked",
			actorType: "user",
			actorId: access.session.user.id,
			metadata: {
				shopifyCustomerEmail: nextProfileEmail,
				previousShopifyCustomerEmail: ticket.shopifyCustomerEmail,
			},
		});
	}

	revalidateTicketView(ticketId);
	return { ok: true };
}
