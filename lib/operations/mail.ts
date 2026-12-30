import { currentBrand } from "@/lib/workspace";
import { getGmailClient } from "@/lib/gmail/client";
import { sendGmailThreadReply } from "@/lib/gmail/send-reply";

function encodeHeader(value: string): string {
	if (/^[\x20-\x7E]*$/.test(value)) return value;
	return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function toBase64Url(value: string): string {
	return Buffer.from(value, "utf8")
		.toString("base64")
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/g, "");
}

function mailboxFrom() {
	const brand = currentBrand();
	const email = brand?.gmailMailbox || brand?.supportFromEmail;
	if (!email) throw new Error("This workspace has no Gmail mailbox connected");
	return {
		email,
		name: brand?.supportFromName || brand?.name || "Operations",
	};
}

function buildRaw(options: {
	to: string[];
	cc?: string[];
	subject: string;
	body: string;
}): string {
	const from = mailboxFrom();
	const headers = [
		`From: ${from.name} <${from.email}>`,
		`To: ${options.to.join(", ")}`,
		...(options.cc?.length ? [`Cc: ${options.cc.join(", ")}`] : []),
		`Subject: ${encodeHeader(options.subject)}`,
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
	];
	return toBase64Url(`${headers.join("\r\n")}\r\n\r\n${options.body}`);
}

export function gmailThreadUrl(threadId: string): string {
	return `https://mail.google.com/mail/u/0/#all/${threadId}`;
}

export function gmailDraftUrl(draftId: string): string {
	return `https://mail.google.com/mail/u/0/#drafts?compose=${draftId}`;
}

export async function sendOpsMail(options: {
	to: string[];
	cc?: string[];
	subject: string;
	body: string;
}): Promise<{ id: string | null; threadId: string | null }> {
	const gmail = await getGmailClient();
	const sent = await gmail.users.messages.send({
		userId: "me",
		requestBody: { raw: buildRaw(options) },
	});
	return { id: sent.data.id ?? null, threadId: sent.data.threadId ?? null };
}

export async function draftOpsMail(options: {
	to: string[];
	cc?: string[];
	subject: string;
	body: string;
}): Promise<{ id: string | null }> {
	const gmail = await getGmailClient();
	const draft = await gmail.users.drafts.create({
		userId: "me",
		requestBody: { message: { raw: buildRaw(options) } },
	});
	return { id: draft.data.id ?? null };
}

export type OpsThreadMessage = {
	id: string;
	from: string;
	date: string;
	body: string;
};

function header(
	headers: Array<{ name?: string | null; value?: string | null }> | undefined,
	name: string,
): string {
	return (
		headers?.find((item) => item.name?.toLowerCase() === name.toLowerCase())
			?.value || ""
	);
}

function decodeBody(data?: string | null): string {
	if (!data) return "";
	return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(
		"utf8",
	);
}

function plainText(payload: {
	mimeType?: string | null;
	body?: { data?: string | null } | null;
	parts?: Array<{
		mimeType?: string | null;
		body?: { data?: string | null } | null;
		parts?: unknown;
	}> | null;
} | null): string {
	if (!payload) return "";
	if (payload.mimeType === "text/plain" && payload.body?.data) {
		return decodeBody(payload.body.data);
	}
	for (const part of payload.parts || []) {
		const text = plainText(part as typeof payload);
		if (text) return text;
	}
	if (payload.body?.data) return decodeBody(payload.body.data);
	return "";
}

export async function findOpsThread(
	poNumber: string,
): Promise<{ threadId: string; threadUrl: string } | null> {
	const gmail = await getGmailClient();
	const found = await gmail.users.threads.list({
		userId: "me",
		q: `"${poNumber}"`,
		maxResults: 5,
	});
	const threadId = found.data.threads?.[0]?.id;
	if (!threadId) return null;
	return { threadId, threadUrl: gmailThreadUrl(threadId) };
}

export async function loadOpsThread(
	threadId: string,
): Promise<OpsThreadMessage[]> {
	const gmail = await getGmailClient();
	const thread = await gmail.users.threads.get({
		userId: "me",
		id: threadId,
		format: "full",
	});
	return (thread.data.messages || []).map((message) => {
		const headers = message.payload?.headers;
		const date = header(headers, "Date");
		return {
			id: message.id || "",
			from: header(headers, "From"),
			date: date ? new Date(date).toLocaleString() : "",
			body: (plainText(message.payload || null) || message.snippet || "").slice(
				0,
				2400,
			),
		};
	});
}

export async function replyOpsThread(options: {
	threadId: string;
	messageId: string;
	to: string[];
	cc?: string[];
	subject: string;
	body: string;
}): Promise<{ id: string; threadId: string }> {
	const from = mailboxFrom();
	const sent = await sendGmailThreadReply({
		threadId: options.threadId,
		inReplyToGmailMessageId: options.messageId,
		toEmail: options.to[0] || "",
		ccEmail: [...options.to.slice(1), ...(options.cc || [])],
		subject: options.subject,
		bodyText: options.body,
		ignorePause: true,
		from,
	});
	return { id: sent.gmailMessageId, threadId: sent.gmailThreadId };
}
