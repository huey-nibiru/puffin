"use server";

import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { revalidateTicketView } from "../_shared/ticket-read-cache";
import { db } from "@/db";
import { attachments, emails, replies, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import {
	SUPPORT_FROM_EMAIL,
	isSyntheticGmailThreadId,
	sendGmailThreadReply,
} from "@/lib/gmail/send-reply";
import { isSupportMailbox, type MailboxAddress } from "@/lib/mail/recipients";
import { uploadObject } from "@/lib/s3/client";
import { findTicketForGmailThread } from "@/lib/gmail/attach-to-ticket";
import { canReplyToAssignedTicket } from "../_shared/can-edit-ticket";
import { assertTicketEditor } from "../_shared/require-ticket-editor";
import { setTicketStatus } from "./update-ticket-status";

export type SendTicketReplyResult =
	| { ok: true }
	| { ok: false; error: string };

const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

async function requireSession() {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	return session;
}

export async function sendTicketReply(
	formData: FormData,
): Promise<SendTicketReplyResult> {
	const session = await requireSession();

	const ticketId = String(formData.get("ticketId") ?? "");
	const requestedToEmail = String(formData.get("toEmail") ?? "").trim();
	const requestedToName = String(formData.get("toName") ?? "").trim();
	const ccList = readMailboxList(formData.get("cc"), "Cc");
	if (!ccList.ok) return ccList;
	const bccList = readMailboxList(formData.get("bcc"), "Bcc");
	if (!bccList.ok) return bccList;
	const text = String(formData.get("bodyText") ?? "").trim();
	const html = sanitizeReplyHtml(String(formData.get("bodyHtml") ?? ""));
	const close = formData.get("close") === "1";
	const files = formData
		.getAll("attachments")
		.filter((value): value is File => value instanceof File && value.size > 0);

	if (!ticketId) {
		return { ok: false, error: "Ticket not found." };
	}
	const access = await assertTicketEditor(ticketId);
	if (!access.ok) return access;
	if (
		!canReplyToAssignedTicket({
			assignedToId: access.ticket.assignedTo,
			userId: access.session.user.id,
			role: access.session.role,
		})
	) {
		return {
			ok: false,
			error: access.ticket.assignedTo
				? "Only the assigned agent can reply to this ticket."
				: "Assign this ticket before sending a reply.",
		};
	}
	if (!text && files.length === 0) {
		return { ok: false, error: "Write a reply before sending." };
	}

	for (const file of files) {
		if (file.size > MAX_ATTACHMENT_BYTES) {
			return {
				ok: false,
				error: `${file.name} is larger than 15MB.`,
			};
		}
	}

	const [ticket] = await db
		.select({
			id: tickets.id,
			status: tickets.status,
			gmailThreadId: tickets.gmailThreadId,
			customerEmail: tickets.customerEmail,
			customerName: tickets.customerName,
		})
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) {
		return { ok: false, error: "Ticket not found." };
	}
	if (ticket.status === "spam" || ticket.status === "trash") {
		return { ok: false, error: "This ticket cannot be emailed." };
	}

	const requested = requestedToEmail ? normalizeEmail(requestedToEmail) : null;
	if (requestedToEmail && !requested) {
		return { ok: false, error: "Enter a valid recipient email." };
	}
	const toEmail = requested ?? ticket.customerEmail;
	if (!isValidEmail(toEmail)) {
		return { ok: false, error: "Enter a valid recipient email." };
	}
	const toName =
		requestedToName && requestedToName.toLowerCase() !== toEmail
			? requestedToName
			: ticket.customerName;
	const cc = withoutAddresses(ccList.people, [toEmail]);
	const bcc = withoutAddresses(bccList.people, [toEmail, ...cc.map((person) => person.email)]);

	const [originatingEmail] = await db
		.select({
			gmailMessageId: emails.gmailMessageId,
			subject: emails.subject,
		})
		.from(emails)
		.where(eq(emails.ticketId, ticketId))
		.orderBy(desc(emails.receivedAt))
		.limit(1);

	const inReplyToGmailMessageId =
		originatingEmail?.gmailMessageId ??
		(
			await db
				.select({ gmailMessageId: emails.gmailMessageId })
				.from(emails)
				.where(eq(emails.gmailThreadId, ticket.gmailThreadId))
				.orderBy(desc(emails.receivedAt))
				.limit(1)
		)[0]?.gmailMessageId ??
		null;

	const replySubject = originatingEmail?.subject ?? null;
	const bodyText = text || files.map((file) => file.name).join(", ");
	const bodyHtml = html
		? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">${html}</div>`
		: null;

	const outboundFiles = await Promise.all(
		files.map(async (file) => ({
			filename: file.name || "attachment",
			contentType: file.type || "application/octet-stream",
			body: Buffer.from(await file.arrayBuffer()),
		})),
	);

	const now = new Date();
	const [existingDraft] = await db
		.select({ id: replies.id, actionId: replies.actionId })
		.from(replies)
		.where(and(eq(replies.ticketId, ticketId), eq(replies.status, "draft")))
		.orderBy(desc(replies.updatedAt))
		.limit(1);

	const replyId = existingDraft
		? (
				await db
					.update(replies)
					.set({
						bodyText,
						bodyHtml,
						toEmail,
						toRecipients: [{ email: toEmail, name: toName }],
						ccRecipients: cc,
						bccRecipients: bcc,
						subject: replySubject,
						updatedAt: now,
					})
					.where(eq(replies.id, existingDraft.id))
					.returning({ id: replies.id })
			)[0].id
		: (
				await db
					.insert(replies)
					.values({
						ticketId,
						gmailThreadId: ticket.gmailThreadId,
						status: "draft",
						fromEmail: SUPPORT_FROM_EMAIL,
						toEmail,
						toRecipients: [{ email: toEmail, name: toName }],
						ccRecipients: cc,
						bccRecipients: bcc,
						subject: replySubject,
						bodyText,
						bodyHtml,
						draftedBy: "user",
					})
					.returning({ id: replies.id })
			)[0].id;

	try {
		const sent = await sendGmailThreadReply({
			threadId: ticket.gmailThreadId,
			inReplyToGmailMessageId,
			toEmail,
			toName,
			ccEmail: cc,
			bccEmail: bcc,
			subject: replySubject,
			bodyText,
			bodyHtml,
			attachments: outboundFiles,
		});

		await db
			.update(replies)
			.set({
				status: "sent",
				gmailMessageId: sent.gmailMessageId,
				gmailThreadId: sent.gmailThreadId || ticket.gmailThreadId,
				sentAt: now,
				approvedBy: session.user.id,
				failureReason: null,
				updatedAt: now,
			})
			.where(eq(replies.id, replyId));

		if (
			sent.gmailThreadId &&
			isSyntheticGmailThreadId(ticket.gmailThreadId) &&
			sent.gmailThreadId !== ticket.gmailThreadId
		) {
			await db
				.update(tickets)
				.set({
					gmailThreadId: sent.gmailThreadId,
					updatedAt: now,
				})
				.where(eq(tickets.id, ticketId));
		}

		for (const [index, file] of outboundFiles.entries()) {
			const key = `tickets/${ticketId}/outbound/${now.getTime()}-${index}-${sanitizeKey(file.filename)}`;
			const { bucket } = await uploadObject({
				key,
				body: file.body,
				contentType: file.contentType,
			});
			await db.insert(attachments).values({
				ticketId,
				s3Bucket: bucket,
				s3Key: key,
				contentType: file.contentType,
				fileSizeBytes: file.body.length,
				originalFilename: file.filename,
			});
		}
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to send email";
		await db
			.update(replies)
			.set({
				status: "failed",
				failureReason: message,
				updatedAt: new Date(),
			})
			.where(eq(replies.id, replyId));
		return { ok: false, error: message };
	}

	if (close && ticket.status !== "closed") {
		const closed = await setTicketStatus(ticketId, "closed");
		if (!closed.ok) return closed;
	}

	revalidateTicketView(ticketId);
	return { ok: true };
}

export async function closeTicket(
	ticketId: string,
): Promise<SendTicketReplyResult> {
	return setTicketStatus(ticketId, "closed");
}

/**
 * Sends a reply on a Gmail thread from Open tickets.
 * Triage still decides whether the thread is a ticket. When it is, the reply
 * is stored on that ticket. When it is not, the reply stays on the thread.
 * A ticket can be answered only by the person it is assigned to.
 * Closing still requires assignment.
 */
export async function sendThreadReply(
	formData: FormData,
): Promise<SendTicketReplyResult> {
	const session = await requireSession();
	if (session.role !== "admin" && session.role !== "agent") {
		return { ok: false, error: "Unauthorized" };
	}

	const threadId = String(formData.get("threadId") ?? "").trim();
	const requestedToEmail = String(formData.get("toEmail") ?? "").trim();
	const requestedToName = String(formData.get("toName") ?? "").trim();
	const ccList = readMailboxList(formData.get("cc"), "Cc");
	if (!ccList.ok) return ccList;
	const bccList = readMailboxList(formData.get("bcc"), "Bcc");
	if (!bccList.ok) return bccList;
	const text = String(formData.get("bodyText") ?? "").trim();
	const html = sanitizeReplyHtml(String(formData.get("bodyHtml") ?? ""));
	const close = formData.get("close") === "1";
	const files = formData
		.getAll("attachments")
		.filter((value): value is File => value instanceof File && value.size > 0);

	if (!threadId) {
		return { ok: false, error: "Conversation not found." };
	}
	if (!text && files.length === 0) {
		return { ok: false, error: "Write a reply before sending." };
	}
	for (const file of files) {
		if (file.size > MAX_ATTACHMENT_BYTES) {
			return { ok: false, error: `${file.name} is larger than 15MB.` };
		}
	}

	const requestedTicketId = String(formData.get("ticketId") ?? "").trim();
	const ticket = await findTicketForGmailThread(
		threadId,
		requestedTicketId || null,
	);
	if (ticket?.status === "closed") {
		return { ok: false, error: "This ticket is closed." };
	}
	if (ticket?.status === "spam" || ticket?.status === "trash") {
		return { ok: false, error: "This conversation cannot be emailed." };
	}
	if (
		ticket &&
		!canReplyToAssignedTicket({
			assignedToId: ticket.assignedTo,
			userId: session.user.id,
			role: session.role,
		})
	) {
		return {
			ok: false,
			error: ticket.assignedTo
				? "Only the assigned agent can reply to this ticket."
				: "Assign this ticket before sending a reply.",
		};
	}

	const requested = requestedToEmail ? normalizeEmail(requestedToEmail) : null;
	if (requestedToEmail && !requested) {
		return { ok: false, error: "Enter a valid recipient email." };
	}
	const toEmail = requested ?? ticket?.customerEmail ?? "";
	if (!isValidEmail(toEmail)) {
		return { ok: false, error: "Enter a valid recipient email." };
	}
	const toName =
		requestedToName && requestedToName.toLowerCase() !== toEmail
			? requestedToName
			: (ticket?.customerName ?? null);
	const cc = withoutAddresses(ccList.people, [toEmail]);
	const bcc = withoutAddresses(bccList.people, [
		toEmail,
		...cc.map((person) => person.email),
	]);

	const [latestEmail] = await db
		.select({
			gmailMessageId: emails.gmailMessageId,
			subject: emails.subject,
		})
		.from(emails)
		.where(eq(emails.gmailThreadId, threadId))
		.orderBy(desc(emails.receivedAt))
		.limit(1);

	const bodyText = text || files.map((file) => file.name).join(", ");
	const bodyHtml = html
		? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">${html}</div>`
		: null;
	const outboundFiles = await Promise.all(
		files.map(async (file) => ({
			filename: file.name || "attachment",
			contentType: file.type || "application/octet-stream",
			body: Buffer.from(await file.arrayBuffer()),
		})),
	);

	const now = new Date();
	const gmailThreadId = ticket?.gmailThreadId || threadId;
	const [reply] = await db
		.insert(replies)
		.values({
			ticketId: ticket?.id ?? null,
			gmailThreadId,
			status: "draft",
			fromEmail: SUPPORT_FROM_EMAIL,
			toEmail,
			toRecipients: [{ email: toEmail, name: toName }],
			ccRecipients: cc,
			bccRecipients: bcc,
			subject: latestEmail?.subject ?? null,
			bodyText,
			bodyHtml,
			draftedBy: "user",
		})
		.returning({ id: replies.id });

	try {
		const sent = await sendGmailThreadReply({
			threadId: gmailThreadId,
			inReplyToGmailMessageId: latestEmail?.gmailMessageId ?? null,
			toEmail,
			toName,
			ccEmail: cc,
			bccEmail: bcc,
			subject: latestEmail?.subject ?? null,
			bodyText,
			bodyHtml,
			attachments: outboundFiles,
		});

		await db
			.update(replies)
			.set({
				status: "sent",
				gmailMessageId: sent.gmailMessageId,
				gmailThreadId: sent.gmailThreadId || gmailThreadId,
				sentAt: now,
				approvedBy: session.user.id,
				failureReason: null,
				updatedAt: now,
			})
			.where(eq(replies.id, reply.id));

		if (
			ticket &&
			sent.gmailThreadId &&
			isSyntheticGmailThreadId(ticket.gmailThreadId) &&
			sent.gmailThreadId !== ticket.gmailThreadId
		) {
			await db
				.update(tickets)
				.set({ gmailThreadId: sent.gmailThreadId, updatedAt: now })
				.where(eq(tickets.id, ticket.id));
		}

		for (const [index, file] of outboundFiles.entries()) {
			const owner = ticket ? `tickets/${ticket.id}` : `threads/${threadId}`;
			const key = `${owner}/outbound/${now.getTime()}-${index}-${sanitizeKey(file.filename)}`;
			const { bucket } = await uploadObject({
				key,
				body: file.body,
				contentType: file.contentType,
			});
			await db.insert(attachments).values({
				ticketId: ticket?.id ?? null,
				s3Bucket: bucket,
				s3Key: key,
				contentType: file.contentType,
				fileSizeBytes: file.body.length,
				originalFilename: file.filename,
			});
		}
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to send email";
		await db
			.update(replies)
			.set({
				status: "failed",
				failureReason: message,
				updatedAt: new Date(),
			})
			.where(eq(replies.id, reply.id));
		return { ok: false, error: message };
	}

	if (close && ticket) {
		const closed = await setTicketStatus(ticket.id, "closed");
		if (!closed.ok) return closed;
	}

	if (ticket) revalidateTicketView(ticket.id);
	revalidatePath("/main");
	revalidatePath("/email");
	return { ok: true };
}

function readMailboxList(
	value: FormDataEntryValue | null,
	label: string,
): { ok: true; people: MailboxAddress[] } | { ok: false; error: string } {
	const text = String(value ?? "").trim();
	if (!text) return { ok: true, people: [] };
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return { ok: false, error: `Enter a valid ${label} email.` };
	}
	if (!Array.isArray(parsed)) {
		return { ok: false, error: `Enter a valid ${label} email.` };
	}
	const people: MailboxAddress[] = [];
	const seen = new Set<string>();
	for (const item of parsed) {
		const emailRaw =
			typeof item === "string"
				? item
				: item && typeof item === "object" && "email" in item
					? String((item as { email?: unknown }).email ?? "")
					: "";
		const nameRaw =
			item && typeof item === "object" && "name" in item
				? String((item as { name?: unknown }).name ?? "")
				: "";
		const email = normalizeEmail(emailRaw);
		if (!email) {
			if (emailRaw.trim()) {
				return { ok: false, error: `${emailRaw.trim()} is not a valid ${label} email.` };
			}
			continue;
		}
		if (seen.has(email) || isSupportMailbox(email)) continue;
		seen.add(email);
		const name = nameRaw.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
		people.push({
			email,
			name: name && name.toLowerCase() !== email ? name.slice(0, 200) : null,
		});
	}
	if (people.length > 50) {
		return { ok: false, error: `Too many ${label} recipients.` };
	}
	return { ok: true, people };
}

function withoutAddresses(people: MailboxAddress[], skip: string[]): MailboxAddress[] {
	const hidden = new Set(skip.map((email) => email.trim().toLowerCase()).filter(Boolean));
	return people.filter((person) => !hidden.has(person.email));
}

function normalizeEmail(value: string): string | null {
	const email = value.trim().toLowerCase();
	return isValidEmail(email) ? email : null;
}

function isValidEmail(value: string): boolean {
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function sanitizeKey(name: string): string {
	const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
	return cleaned.slice(0, 80) || "attachment";
}

function sanitizeReplyHtml(html: string): string {
	const cleaned = html
		.replace(/<script[\s\S]*?<\/script>/gi, "")
		.replace(/<style[\s\S]*?<\/style>/gi, "")
		.replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
		.replace(/<img\b[^>]*>/gi, "")
		.replace(/<video\b[^>]*>[\s\S]*?<\/video>/gi, "")
		.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
		.replace(/(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi, "$1=$2#$2")
		.trim();
	const text = cleaned
		.replace(/<br\s*\/?>/gi, "")
		.replace(/&nbsp;/gi, " ")
		.replace(/<[^>]+>/g, "")
		.trim();
	return text ? cleaned : "";
}
