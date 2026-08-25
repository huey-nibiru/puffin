import { getGmailClient } from "./client";

export const SUPPORT_FROM_NAME = "Nooly Syrup";
export const SUPPORT_FROM_EMAIL = "hello@drinknooly.com";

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

function toBase64Url(raw: string): string {
	return Buffer.from(raw, "utf8")
		.toString("base64")
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
}

export async function sendGmailThreadReply(options: {
	threadId: string;
	inReplyToGmailMessageId: string | null;
	toEmail: string;
	toName?: string | null;
	subject: string | null;
	bodyText: string;
}): Promise<{ gmailMessageId: string }> {
	const gmail = getGmailClient();

	let inReplyTo: string | null = null;
	let references: string | null = null;
	let subject = options.subject?.trim() || "Your Nooly support request";

	if (options.inReplyToGmailMessageId) {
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
	}

	if (!/^re:/i.test(subject)) {
		subject = `Re: ${subject}`;
	}

	const to = options.toName
		? `${encodeHeader(options.toName)} <${options.toEmail}>`
		: options.toEmail;

	const headerLines = [
		`From: ${SUPPORT_FROM_NAME} <${SUPPORT_FROM_EMAIL}>`,
		`To: ${to}`,
		`Subject: ${encodeHeader(subject)}`,
		`MIME-Version: 1.0`,
		`Content-Type: text/plain; charset="UTF-8"`,
		`Content-Transfer-Encoding: 8bit`,
	];
	if (inReplyTo) headerLines.push(`In-Reply-To: ${inReplyTo}`);
	if (references) headerLines.push(`References: ${references}`);

	const raw = toBase64Url(
		`${headerLines.join("\r\n")}\r\n\r\n${options.bodyText.replace(/\n/g, "\r\n")}`,
	);

	const sent = await gmail.users.messages.send({
		userId: "me",
		requestBody: {
			raw,
			threadId: options.threadId,
		},
	});

	if (!sent.data.id) {
		throw new Error("Gmail did not return a message id");
	}

	return { gmailMessageId: sent.data.id };
}
