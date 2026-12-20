"use server";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { actions, auditLog, emails, tickets, users } from "@/db/schema";
import { auth } from "@/lib/auth";
import { formatTicketNumber } from "@/lib/workspace";
import { listSlackUsersForToken, postChannelMessage } from "@/lib/slack/client";
import { slackAccessForUser } from "@/lib/slack/connection";
import { slackNoteFallback, slackNoteMrkdwn } from "@/lib/slack/mentions";
import { getOrderById } from "@/lib/shopify/orders";
import { ticketQueueUrl } from "@/lib/ticket-queue-url";
import {
	isActionType,
	issueSummaryLabel,
	type ActionType,
} from "../_shared/action-types";
import { formatAssigneeName } from "../_shared/format";
import { shopifyAdminOrderUrl } from "../_shared/shopify-admin-url";
import { revalidateTicketView } from "../_shared/ticket-read-cache";
import { writeTicketRemark } from "./write-ticket-remark";

const MAX_NOTE_CHARS = 500;
const MAX_SUMMARY_CHARS = 1500;
const SLACK_CHANNEL_ID_RE = /^[CG][A-Z0-9]{8,}$/i;

const STATUS_LABELS: Record<string, string> = {
	open: "Open",
	snoozed: "Snoozed",
	closed: "Closed",
	spam: "Spam",
	trash: "Trash",
};

export type ShareTicketToSlackResult =
	| { ok: true; channelName: string }
	| { ok: false; error: string };

export async function shareTicketToSlack(
	ticketId: string,
	channelId: string,
	channelName: string,
	note?: string,
): Promise<ShareTicketToSlackResult> {
	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	if (!ticketId) {
		return { ok: false, error: "Ticket not found." };
	}
	const access = await slackAccessForUser(session.user.id);
	if (!access) {
		return {
			ok: false,
			error: "Sign in with Slack before sharing this ticket.",
		};
	}
	if (!SLACK_CHANNEL_ID_RE.test(channelId.trim())) {
		return { ok: false, error: "Choose a Slack channel." };
	}

	const noteText = (note ?? "").trim().slice(0, MAX_NOTE_CHARS);
	const safeChannelName = formatChannelName(channelName);
	const mentionUsers = noteText.includes("@")
		? await listSlackUsersForToken(access.token).catch((error) => {
				console.error(
					"[shareTicketToSlack] Slack people lookup failed:",
					error,
				);
				return [];
			})
		: [];
	const noteMrkdwn = noteText ? slackNoteMrkdwn(noteText, mentionUsers) : "";
	const noteFallback = noteText
		? slackNoteFallback(noteText, mentionUsers)
		: "";

	const [[ticket], [actor], pendingAction] = await Promise.all([
		db
			.select({
				id: tickets.id,
				customerName: tickets.customerName,
				category: tickets.category,
				priority: tickets.priority,
				status: tickets.status,
				aiSummary: tickets.aiSummary,
				orderId: tickets.orderId,
				assignedTo: tickets.assignedTo,
			})
			.from(tickets)
			.where(eq(tickets.id, ticketId))
			.limit(1),
		db
			.select({ name: users.name, email: users.email })
			.from(users)
			.where(eq(users.id, session.user.id))
			.limit(1),
		db
			.select({ type: actions.type })
			.from(actions)
			.where(
				and(
					eq(actions.ticketId, ticketId),
					eq(actions.status, "pending_approval"),
				),
			)
			.limit(1)
			.then((rows) => rows[0] ?? null),
	]);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}

	const assignee = ticket.assignedTo
		? (
				await db
					.select({ name: users.name, email: users.email })
					.from(users)
					.where(eq(users.id, ticket.assignedTo))
					.limit(1)
			)[0]
		: null;

	const [originatingEmail] = await db
		.select({ subject: emails.subject })
		.from(emails)
		.where(eq(emails.ticketId, ticketId))
		.orderBy(desc(emails.receivedAt))
		.limit(1);

	const order = ticket.orderId
		? await getOrderById(ticket.orderId).catch((err) => {
				console.error("[shareTicketToSlack] Shopify order lookup failed:", err);
				return null;
			})
		: null;

	const ticketNumber = formatTicketNumber(ticket.id);
	const actionType = asActionType(pendingAction?.type);
	const issue = issueSummaryLabel(actionType, ticket.category);
	const customerName = ticket.customerName?.trim() || "Unknown customer";
	const actorName = actor ? formatAssigneeName(actor) : "a teammate";
	const assigneeName = assignee ? formatAssigneeName(assignee) : "Unassigned";
	const orderName = formatOrderName(
		order?.orderName ?? (ticket.orderId ? ticket.orderId : null),
	);
	const shopifyOrderUrl = order?.shopifyOrderId
		? shopifyAdminOrderUrl(order.shopifyOrderId)
		: ticket.orderId
			? shopifyAdminOrderUrl(ticket.orderId)
			: null;
	const ticketUrl = await ticketQueueUrl(ticket.id);
	const aiSummary = truncate(
		ticket.aiSummary?.trim() || "No AI summary on this ticket.",
		MAX_SUMMARY_CHARS,
	);
	const emailSubject = originatingEmail?.subject?.trim() || null;
	const statusLabel = STATUS_LABELS[ticket.status] ?? ticket.status;
	const fallbackText = noteFallback
		? `${actorName} shared ${ticketNumber} (${issue}) in ${safeChannelName}: ${noteFallback}`
		: `${actorName} shared ${ticketNumber} (${issue}) in ${safeChannelName}`;

	try {
		await postChannelMessage({
			token: access.token,
			channelId: channelId.trim(),
			text: fallbackText,
			blocks: buildShareBlocks({
				ticketNumber,
				issue,
				customerName,
				assigneeName,
				statusLabel,
				priority: titleCase(ticket.priority),
				orderName,
				shopifyOrderUrl,
				ticketUrl,
				aiSummary,
				emailSubject,
				actorName,
				noteMrkdwn,
			}),
		});
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Couldn't post to Slack.";
		return { ok: false, error: message };
	}

	const remark = noteText
		? `Shared this ticket in ${safeChannelName}: ${noteText}`
		: `Shared this ticket in ${safeChannelName}.`;
	await writeTicketRemark(ticketId, session.user.id, remark);
	await db.insert(auditLog).values({
		entityType: "ticket",
		entityId: ticketId,
		event: "ticket.shared_to_slack",
		actorType: "user",
		actorId: session.user.id,
		metadata: {
			channelId: channelId.trim(),
			channelName: safeChannelName,
		},
	});
	revalidateTicketView(ticketId);
	return { ok: true, channelName: safeChannelName };
}

function asActionType(value: string | undefined): ActionType | null {
	if (!value || !isActionType(value)) return null;
	return value;
}

function formatChannelName(value: string): string {
	const trimmed = value.trim().replace(/^#+/, "");
	return trimmed ? `#${trimmed}` : "#channel";
}

function formatOrderName(value: string | null): string {
	const trimmed = value?.trim() ?? "";
	if (!trimmed) return "None matched";
	return trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
}

function titleCase(value: string): string {
	return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function truncate(value: string, max: number): string {
	const trimmed = value.trim();
	if (trimmed.length <= max) return trimmed;
	return `${trimmed.slice(0, max).trimEnd()}…`;
}

function escapeMrkdwn(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

function buildShareBlocks(options: {
	ticketNumber: string;
	issue: string;
	customerName: string;
	assigneeName: string;
	statusLabel: string;
	priority: string;
	orderName: string;
	shopifyOrderUrl: string | null;
	ticketUrl: string | null;
	aiSummary: string;
	emailSubject: string | null;
	actorName: string;
	noteMrkdwn: string;
}): Record<string, unknown>[] {
	const header = truncate(`${options.ticketNumber} · ${options.issue}`, 150);
	const orderValue = options.shopifyOrderUrl
		? `<${options.shopifyOrderUrl}|${escapeMrkdwn(options.orderName)}>`
		: escapeMrkdwn(options.orderName);
	const blocks: Record<string, unknown>[] = [
		{
			type: "header",
			text: { type: "plain_text", text: header, emoji: true },
		},
		{
			type: "section",
			fields: [
				{
					type: "mrkdwn",
					text: `*Customer*\n${escapeMrkdwn(options.customerName)}`,
				},
				{
					type: "mrkdwn",
					text: `*Assigned*\n${escapeMrkdwn(options.assigneeName)}`,
				},
				{
					type: "mrkdwn",
					text: `*Status*\n${escapeMrkdwn(options.statusLabel)}`,
				},
				{
					type: "mrkdwn",
					text: `*Order*\n${orderValue}`,
				},
			],
		},
	];
	if (options.emailSubject) {
		blocks.push({
			type: "section",
			text: {
				type: "mrkdwn",
				text: `*Subject*\n${escapeMrkdwn(options.emailSubject)}`,
			},
		});
	}
	blocks.push({
		type: "section",
		text: {
			type: "mrkdwn",
			text: `*AI summary*\n${escapeMrkdwn(options.aiSummary)}`,
		},
	});
	if (options.noteMrkdwn) {
		blocks.push({
			type: "section",
			text: {
				type: "mrkdwn",
				text: `*${escapeMrkdwn(options.actorName)}*\n${options.noteMrkdwn}`,
			},
		});
	} else {
		blocks.push({
			type: "context",
			elements: [
				{
					type: "mrkdwn",
					text: `Shared by ${escapeMrkdwn(options.actorName)}`,
				},
			],
		});
	}
	if (options.ticketUrl) {
		blocks.push({
			type: "actions",
			elements: [
				{
					type: "button",
					text: { type: "plain_text", text: "Open in puffin", emoji: true },
					url: options.ticketUrl,
					action_id: "open_puffin_ticket",
				},
			],
		});
	}
	return blocks;
}
