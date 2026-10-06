import { desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { emails, tickets, users } from "@/db/schema";
import { sendGmailMessage } from "@/lib/gmail/send-reply";
import { getOrderById } from "@/lib/shopify/orders";
import { TICKET_CATEGORY_LABELS } from "../_shared/action-types";
import { formatAssigneeName, getLatestMessage } from "../_shared/format";
import { shopifyAdminOrderUrl } from "../_shared/shopify-order";

const MAX_MESSAGE_CHARS = 2000;

export async function sendEscalationEmail(options: {
	ticketId: string;
	escalateToUserId: string;
	escalatedByUserId: string;
}): Promise<{
	sentToEmail: string;
	sentToName: string | null;
	gmailMessageId: string;
}> {
	const [[admin], [escalatedBy], [ticket]] = await Promise.all([
		db
			.select({
				id: users.id,
				name: users.name,
				email: users.email,
				role: users.role,
				status: users.status,
			})
			.from(users)
			.where(eq(users.id, options.escalateToUserId))
			.limit(1),
		db
			.select({ name: users.name, email: users.email })
			.from(users)
			.where(eq(users.id, options.escalatedByUserId))
			.limit(1),
		db
			.select({
				id: tickets.id,
				customerName: tickets.customerName,
				customerEmail: tickets.customerEmail,
				category: tickets.category,
				priority: tickets.priority,
				message: tickets.message,
				aiSummary: tickets.aiSummary,
				orderId: tickets.orderId,
				openedAt: tickets.openedAt,
			})
			.from(tickets)
			.where(eq(tickets.id, options.ticketId))
			.limit(1),
	]);

	if (!admin || admin.role !== "admin" || admin.status === "revoked") {
		throw new Error("Choose an admin to escalate to.");
	}
	if (!admin.email.trim()) {
		throw new Error("The selected admin does not have an email address.");
	}
	if (!ticket) {
		throw new Error("Ticket not found");
	}

	const [originatingEmail] = await db
		.select({ subject: emails.subject, bodyText: emails.bodyText })
		.from(emails)
		.where(eq(emails.ticketId, options.ticketId))
		.orderBy(desc(emails.receivedAt))
		.limit(1);

	const order = ticket.orderId
		? await getOrderById(ticket.orderId).catch((err) => {
				console.error("[sendEscalationEmail] Shopify order lookup failed:", err);
				return null;
			})
		: null;

	const ticketNumber = `NOOLY-CX-${ticket.id.slice(0, 5)}`;
	const customerName = ticket.customerName?.trim() || "Unknown customer";
	const category = ticket.category
		? (TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category)
		: "Uncategorized";
	const priority = titleCase(ticket.priority);
	const orderName = order?.orderName
		? formatOrderName(order.orderName)
		: ticket.orderId
			? formatOrderName(ticket.orderId)
			: "None matched";
	const shopifyOrderUrl = order?.shopifyOrderId
		? shopifyAdminOrderUrl(order.shopifyOrderId)
		: ticket.orderId
			? shopifyAdminOrderUrl(ticket.orderId)
			: null;
	const openedAt = formatOpenedAt(ticket.openedAt);
	const escalatedByName = escalatedBy
		? formatAssigneeName(escalatedBy)
		: "a teammate";
	const ticketUrl = await ticketQueueUrl(ticket.id);
	const customerMessage = truncate(
		getLatestMessage(originatingEmail?.bodyText ?? ticket.message ?? ""),
		MAX_MESSAGE_CHARS,
	);
	const aiSummary = ticket.aiSummary?.trim() || "No AI summary on this ticket.";
	const emailSubject = originatingEmail?.subject?.trim() || null;

	const fields: Array<{ label: string; value: string; href?: string | null }> = [
		{ label: "Ticket", value: ticketNumber },
		{ label: "Escalated by", value: escalatedByName },
		{ label: "Assigned to", value: formatAssigneeName(admin) },
		{ label: "Customer", value: `${customerName} <${ticket.customerEmail}>` },
		{ label: "Category", value: category },
		{ label: "Priority", value: priority },
		{ label: "Order", value: orderName, href: shopifyOrderUrl },
		{ label: "Opened", value: openedAt },
	];
	if (emailSubject) {
		fields.splice(1, 0, { label: "Subject", value: emailSubject });
	}

	const bodyText = [
		"This ticket needs management attention.",
		"",
		...fields.map((field) =>
			field.href
				? `${field.label}: ${field.value} (${field.href})`
				: `${field.label}: ${field.value}`,
		),
		"",
		"AI summary:",
		aiSummary,
		"",
		"Customer message:",
		customerMessage || "(no message body)",
		...(ticketUrl ? ["", `Open in Nooly: ${ticketUrl}`] : []),
	].join("\n");

	const bodyHtml = [
		`<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">`,
		`<p style="margin:0 0 16px"><strong>This ticket needs management attention.</strong></p>`,
		`<table style="border-collapse:collapse;margin:0 0 16px">`,
		...fields.map((field) => {
			const value = field.href
				? `<a href="${escapeHtml(field.href)}">${escapeHtml(field.value)}</a>`
				: escapeHtml(field.value);
			return `<tr><td style="padding:2px 16px 2px 0;color:#666;vertical-align:top">${escapeHtml(field.label)}</td><td style="padding:2px 0;vertical-align:top">${value}</td></tr>`;
		}),
		`</table>`,
		`<p style="margin:0 0 4px;color:#666">AI summary</p>`,
		`<p style="margin:0 0 16px;white-space:pre-wrap">${escapeHtml(aiSummary)}</p>`,
		`<p style="margin:0 0 4px;color:#666">Customer message</p>`,
		`<p style="margin:0 0 16px;white-space:pre-wrap">${escapeHtml(customerMessage || "(no message body)")}</p>`,
		ticketUrl
			? `<p style="margin:0"><a href="${escapeHtml(ticketUrl)}">Open this ticket in Nooly</a></p>`
			: "",
		`</div>`,
	].join("");

	const sent = await sendGmailMessage({
		toEmail: admin.email,
		toName: admin.name,
		subject: `Management attention needed · ${ticketNumber}`,
		bodyText,
		bodyHtml,
	});

	return {
		sentToEmail: admin.email,
		sentToName: admin.name,
		gmailMessageId: sent.gmailMessageId,
	};
}

function formatOrderName(value: string): string {
	const trimmed = value.trim();
	if (!trimmed) return "None matched";
	return trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
}

function titleCase(value: string): string {
	return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function formatOpenedAt(value: Date): string {
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
		hour: "numeric",
		minute: "2-digit",
	}).format(value);
}

function truncate(value: string, max: number): string {
	const trimmed = value.trim();
	if (trimmed.length <= max) return trimmed;
	return `${trimmed.slice(0, max).trimEnd()}…`;
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

async function ticketQueueUrl(ticketId: string): Promise<string | null> {
	const envUrl =
		process.env.AUTH_URL?.trim() || process.env.NEXTAUTH_URL?.trim();
	if (envUrl) {
		return `${envUrl.replace(/\/$/, "")}/main?ticket=${ticketId}`;
	}
	const vercelHost =
		process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
		process.env.VERCEL_URL?.trim();
	if (vercelHost) {
		const host = vercelHost.replace(/^https?:\/\//, "");
		return `https://${host}/main?ticket=${ticketId}`;
	}
	try {
		const requestHeaders = await headers();
		const host =
			requestHeaders.get("x-forwarded-host") || requestHeaders.get("host");
		const proto = requestHeaders.get("x-forwarded-proto") || "http";
		if (host) return `${proto}://${host}/main?ticket=${ticketId}`;
	} catch {
		// Server action without a request origin — omit the link.
	}
	return null;
}
