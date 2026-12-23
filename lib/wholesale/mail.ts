import { currentBrand } from "@/lib/workspace";
import { getGmailClient } from "@/lib/gmail/client";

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

function buildRaw(options: {
	to: string;
	subject: string;
	body: string;
}): string {
	const brand = currentBrand();
	const fromEmail =
		brand?.gmailMailbox || brand?.supportFromEmail || "me";
	const fromName = brand?.supportFromName || brand?.name || "Sales team";
	const signature = brand?.signature?.trim();
	const body = signature ? `${options.body}\n\n${signature}` : options.body;
	const headers = [
		`From: ${fromName} <${fromEmail}>`,
		`To: ${options.to}`,
		`Subject: ${encodeHeader(options.subject)}`,
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
	];
	return toBase64Url(`${headers.join("\r\n")}\r\n\r\n${body}`);
}

export async function sendWholesaleMail(options: {
	to: string;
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

export async function draftWholesaleMail(options: {
	to: string;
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
