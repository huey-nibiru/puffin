import { currentBrand } from "@/lib/workspace";
import { OutgoingPausedError, prepareOutbound } from "@/lib/inboxes/runtime";
import { getGmailClient } from "./client";

export { OutgoingPausedError };

export function supportFromAddress(): { name: string; email: string } {
	const brand = currentBrand();
	if (!brand?.supportFromEmail) {
		throw new Error("This workspace has no support address");
	}
	return { name: brand.supportFromName, email: brand.supportFromEmail };
}

export function isSupportFromEmail(
	fromEmail: string | null | undefined,
): boolean {
	const expected = currentBrand()?.supportFromEmail;
	if (!fromEmail || !expected) return false;
	return fromEmail.trim().toLowerCase() === expected.toLowerCase();
}

type Header = { name?: string | null; value?: string | null };

function getHeader(headers: Header[] | undefined, name: string): string | null {
	return (
		headers?.find((header) => header.name?.toLowerCase() === name.toLowerCase())
			?.value ?? null
	);
}

function encodeHeader(value: string): string {
	if (/^[\x20-\x7E]*$/.test(value)) return value;
	return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

const MAILBOX_SPECIALS = /[()<>[\]:;@\\,."]/;

/**
 * Build a single RFC 5322 mailbox. A comma or period in an unquoted display
 * name (for example "Mr. John Doe, Ph.D.") makes Gmail reject the
 * message with "Invalid To header".
 */
export function formatMailbox(email: string, name?: string | null): string {
	const address = email.trim();
	const displayName =
		name
			?.replace(/[\r\n]+/g, " ")
			.replace(/\s+/g, " ")
			.trim() ?? "";
	if (!displayName || displayName.toLowerCase() === address.toLowerCase()) {
		return address;
	}
	if (/[^\x20-\x7E]/.test(displayName)) {
		return `${encodeHeader(displayName)} <${address}>`;
	}
	if (MAILBOX_SPECIALS.test(displayName)) {
		const escaped = displayName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
		return `"${escaped}" <${address}>`;
	}
	return `${displayName} <${address}>`;
}

function toBase64Url(raw: string): string {
	return Buffer.from(raw, "utf8")
		.toString("base64")
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
}

export type OutboundAttachment = {
	filename: string;
	contentType: string;
	body: Buffer;
};

export function isSyntheticGmailThreadId(threadId: string): boolean {
	return threadId.startsWith("web-form-");
}

function isRealGmailThreadId(
	threadId: string | null | undefined,
): threadId is string {
	return (
		typeof threadId === "string" &&
		threadId.length > 0 &&
		!isSyntheticGmailThreadId(threadId)
	);
}

function isInvalidThreadError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error);
	return /thread[_ ]id/i.test(message) || /invalid.*thread/i.test(message);
}

/** Send a new email that is not part of an existing customer thread. */
export async function sendGmailMessage(options: {
	toEmail: string;
	toName?: string | null;
	ccEmail?: string | string[] | null;
	subject: string;
	bodyText: string;
	bodyHtml?: string | null;
	/** Send even when the inbox is set to hold outgoing mail. */
	ignorePause?: boolean;
	/** Used when the request has no in-memory store brand. */
	from?: { name: string; email: string } | null;
}): Promise<{ gmailMessageId: string; gmailThreadId: string }> {
	return sendGmailThreadReply({
		threadId: "",
		inReplyToGmailMessageId: null,
		toEmail: options.toEmail,
		toName: options.toName,
		ccEmail: options.ccEmail,
		subject: options.subject,
		bodyText: options.bodyText,
		bodyHtml: options.bodyHtml,
		ignorePause: options.ignorePause,
		from: options.from,
	});
}

export async function sendGmailThreadReply(options: {
	threadId: string;
	inReplyToGmailMessageId: string | null;
	toEmail: string;
	toName?: string | null;
	ccEmail?: string | string[] | null;
	subject: string | null;
	bodyText: string;
	bodyHtml?: string | null;
	attachments?: OutboundAttachment[];
	ignorePause?: boolean;
	kind?: "agent" | "ai";
	from?: { name: string; email: string } | null;
}): Promise<{ gmailMessageId: string; gmailThreadId: string }> {
	let bodyText = options.bodyText;
	let bodyHtml = options.bodyHtml ?? null;
	let bcc: string | null = null;
	try {
		const prepared = await prepareOutbound({
			bodyText,
			bodyHtml,
			kind: options.kind ?? "agent",
			ignorePause: options.ignorePause,
			payload: {
				threadId: options.threadId,
				inReplyToGmailMessageId: options.inReplyToGmailMessageId,
				toEmail: options.toEmail,
				toName: options.toName ?? null,
				ccEmail: options.ccEmail ?? null,
				subject: options.subject,
				bodyText,
				bodyHtml,
				kind: options.kind ?? "agent",
			},
		});
		if (prepared.queued) throw new OutgoingPausedError();
		bodyText = prepared.bodyText;
		bodyHtml = prepared.bodyHtml;
		bcc = prepared.bcc;
	} catch (error) {
		if (error instanceof OutgoingPausedError) throw error;
		console.error("[send-reply] inbox policy skipped", error);
	}

	const gmail = await getGmailClient();

	let inReplyTo: string | null = null;
	let references: string | null = null;
	let subject = options.subject?.trim() || "Your puffin support request";
	const threadId = isRealGmailThreadId(options.threadId)
		? options.threadId
		: null;

	if (options.inReplyToGmailMessageId) {
		try {
			const original = await gmail.users.messages.get({
				userId: "me",
				id: options.inReplyToGmailMessageId,
				format: "metadata",
				metadataHeaders: ["Message-ID", "References", "Subject"],
			});
			const headers = original.data.payload?.headers;
			inReplyTo = getHeader(headers, "Message-ID");
			const existingRefs = getHeader(headers, "References");
			references = [existingRefs, inReplyTo].filter(Boolean).join(" ");
			const originalSubject = getHeader(headers, "Subject");
			if (originalSubject) {
				subject = originalSubject;
			}
		} catch (error) {
			console.warn(
				"[send-reply] could not load original Gmail headers; sending without In-Reply-To",
				error,
			);
		}
	}

	if ((inReplyTo || threadId) && !/^re:/i.test(subject)) {
		subject = `Re: ${subject}`;
	}

	const to = formatMailbox(options.toEmail, options.toName);

	const mime = buildMimeBody({
		bodyText,
		bodyHtml,
		attachments: options.attachments,
	});

	const from = options.from?.email ? options.from : supportFromAddress();
	const headerLines = [
		`From: ${from.name} <${from.email}>`,
		`To: ${to}`,
		`Subject: ${encodeHeader(subject)}`,
		`MIME-Version: 1.0`,
		`Content-Type: ${mime.contentType}`,
	];
	const cc = formatCcHeader(options.ccEmail);
	if (cc) headerLines.splice(2, 0, `Cc: ${cc}`);
	if (bcc) headerLines.splice(2, 0, `Bcc: ${bcc}`);
	if (inReplyTo) headerLines.push(`In-Reply-To: ${inReplyTo}`);
	if (references) headerLines.push(`References: ${references}`);

	const raw = toBase64Url(`${headerLines.join("\r\n")}\r\n\r\n${mime.body}`);

	const requestBody: { raw: string; threadId?: string } = { raw };
	if (threadId) requestBody.threadId = threadId;

	let sent;
	try {
		sent = await gmail.users.messages.send({
			userId: "me",
			requestBody,
		});
	} catch (error) {
		if (!requestBody.threadId || !isInvalidThreadError(error)) {
			throw error;
		}
		sent = await gmail.users.messages.send({
			userId: "me",
			requestBody: { raw },
		});
	}

	if (!sent.data.id) {
		throw new Error("Gmail did not return a message id");
	}

	return {
		gmailMessageId: sent.data.id,
		gmailThreadId: sent.data.threadId || threadId || sent.data.id,
	};
}

function formatCcHeader(
	value: string | string[] | null | undefined,
): string | null {
	const emails = (Array.isArray(value) ? value : [value])
		.map((email) => email?.trim() ?? "")
		.filter(Boolean);
	return emails.length > 0 ? emails.join(", ") : null;
}

function wrapBase64(value: string): string {
	return value.replace(/(.{76})/g, "$1\r\n").replace(/\r\n$/, "");
}

function asciiFilename(name: string): string {
	const cleaned = name.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "'");
	return cleaned.slice(0, 120) || "attachment";
}

function buildMimeBody(options: {
	bodyText: string;
	bodyHtml?: string | null;
	attachments?: OutboundAttachment[];
}): { contentType: string; body: string } {
	const text = options.bodyText.replace(/\n/g, "\r\n");
	const html = options.bodyHtml?.trim()
		? options.bodyHtml.replace(/\n/g, "\r\n")
		: null;
	const attachments = options.attachments ?? [];

	if (!html && attachments.length === 0) {
		return {
			contentType: `text/plain; charset="UTF-8"`,
			body: text,
		};
	}

	const altBoundary = `=_puffin_alt_${Date.now()}`;
	const mixedBoundary = `=_puffin_mixed_${Date.now()}`;

	const alternativeParts = [
		`--${altBoundary}`,
		`Content-Type: text/plain; charset="UTF-8"`,
		`Content-Transfer-Encoding: 8bit`,
		``,
		text,
	];
	if (html) {
		alternativeParts.push(
			`--${altBoundary}`,
			`Content-Type: text/html; charset="UTF-8"`,
			`Content-Transfer-Encoding: 8bit`,
			``,
			html,
		);
	}
	alternativeParts.push(`--${altBoundary}--`);
	const alternative = alternativeParts.join("\r\n");

	if (attachments.length === 0) {
		return {
			contentType: `multipart/alternative; boundary="${altBoundary}"`,
			body: alternative,
		};
	}

	const mixedParts = [
		`--${mixedBoundary}`,
		`Content-Type: multipart/alternative; boundary="${altBoundary}"`,
		``,
		alternative,
	];

	for (const file of attachments) {
		const filename = asciiFilename(file.filename);
		mixedParts.push(
			`--${mixedBoundary}`,
			`Content-Type: ${file.contentType || "application/octet-stream"}; name="${filename}"`,
			`Content-Disposition: attachment; filename="${filename}"`,
			`Content-Transfer-Encoding: base64`,
			``,
			wrapBase64(file.body.toString("base64")),
		);
	}

	mixedParts.push(`--${mixedBoundary}--`);

	return {
		contentType: `multipart/mixed; boundary="${mixedBoundary}"`,
		body: mixedParts.join("\r\n"),
	};
}
