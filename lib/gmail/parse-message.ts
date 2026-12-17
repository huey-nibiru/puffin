import type { gmail_v1 } from "googleapis";
import {
	parseAddressList,
	parseFromHeader,
	type MailboxAddress,
} from "@/lib/mail/addresses";
import { omitPreviousMessageTimestamp, stripQuotedHtml } from "./strip-quoted";

export type { MailboxAddress };

export type ParsedInboundEmail = {
	gmailMessageId: string;
	gmailThreadId: string;
	fromEmail: string;
	fromName: string | null;
	toEmail: string | null;
	toRecipients: MailboxAddress[];
	ccRecipients: MailboxAddress[];
	bccRecipients: MailboxAddress[];
	subject: string | null;
	bodyText: string | null;
	bodyHtml: string | null;
	receivedAt: Date;
};

function getHeader(
	headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
	name: string,
): string | undefined {
	const value = headers?.find(
		(header) => header.name?.toLowerCase() === name.toLowerCase(),
	)?.value;
	return value ?? undefined;
}

export function recipientsFromHeaders(
	headers: gmail_v1.Schema$MessagePartHeader[] | null | undefined,
): { to: MailboxAddress[]; cc: MailboxAddress[]; bcc: MailboxAddress[] } {
	return {
		to: parseAddressList(getHeader(headers ?? undefined, "To")),
		cc: parseAddressList(getHeader(headers ?? undefined, "Cc")),
		bcc: parseAddressList(getHeader(headers ?? undefined, "Bcc")),
	};
}

export function recipientsFromGmailMessage(message: {
	payload?: { headers?: gmail_v1.Schema$MessagePartHeader[] | null } | null;
}): { to: MailboxAddress[]; cc: MailboxAddress[]; bcc: MailboxAddress[] } {
	return recipientsFromHeaders(message.payload?.headers);
}

export { parseFromHeader };

function decodeBase64Url(data: string): string {
	const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
	return Buffer.from(normalized, "base64").toString("utf8");
}

function extractBodies(
	part: gmail_v1.Schema$MessagePart | undefined,
): { text: string | null; html: string | null } {
	if (!part) {
		return { text: null, html: null };
	}

	let text: string | null = null;
	let html: string | null = null;

	if (part.body?.data) {
		const decoded = decodeBase64Url(part.body.data);
		if (part.mimeType === "text/plain") {
			text = decoded;
		} else if (part.mimeType === "text/html") {
			html = decoded;
		}
	}

	for (const child of part.parts ?? []) {
		const nested = extractBodies(child);
		text ??= nested.text;
		html ??= nested.html;
	}

	return { text, html };
}

function parseReceivedAt(
	message: gmail_v1.Schema$Message,
): Date {
	if (message.internalDate) {
		return new Date(Number(message.internalDate));
	}

	const dateHeader = getHeader(message.payload?.headers, "Date");
	if (dateHeader) {
		const parsed = new Date(dateHeader);
		if (!Number.isNaN(parsed.getTime())) {
			return parsed;
		}
	}

	return new Date();
}

export function parseGmailMessage(
	message: gmail_v1.Schema$Message,
): ParsedInboundEmail | null {
	if (!message.id || !message.threadId) {
		return null;
	}

	const headers = message.payload?.headers;
	const fromHeader = getHeader(headers, "From");
	if (!fromHeader) {
		return null;
	}

	const { email, name } = parseFromHeader(fromHeader);
	const recipients = recipientsFromHeaders(headers);
	const { text, html } = extractBodies(message.payload);

	return {
		gmailMessageId: message.id,
		gmailThreadId: message.threadId,
		fromEmail: email,
		fromName: name,
		toEmail: recipients.to[0]?.email ?? null,
		toRecipients: recipients.to,
		ccRecipients: recipients.cc,
		bccRecipients: recipients.bcc,
		subject: getHeader(headers, "Subject") ?? null,
		bodyText: text == null ? null : omitPreviousMessageTimestamp(text),
		bodyHtml: html == null ? null : stripQuotedHtml(html),
		receivedAt: parseReceivedAt(message),
	};
}
