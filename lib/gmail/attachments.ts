import type { gmail_v1 } from "googleapis";
import { db } from "@/db";
import { attachments } from "@/db/schema";
import { uploadObject } from "@/lib/s3/client";

type AttachmentPart = {
	filename: string | null;
	mimeType: string;
	size: number | null;
	attachmentId: string | null;
	data: string | null;
};

function getHeader(
	headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
	name: string,
): string | undefined {
	return (
		headers?.find((header) => header.name?.toLowerCase() === name.toLowerCase())
			?.value ?? undefined
	);
}

function isAttachmentPart(part: gmail_v1.Schema$MessagePart): boolean {
	const mime = part.mimeType ?? "";
	if (mime.startsWith("multipart/")) return false;

	const filename = part.filename?.trim();
	if (filename) return true;

	const disposition = getHeader(part.headers, "Content-Disposition")?.toLowerCase() ?? "";
	if (disposition.includes("attachment")) return true;

	if (mime === "text/plain" || mime === "text/html") return false;

	// Inline photos customers paste in (damage pics, screenshots).
	if (part.body?.attachmentId && mime.startsWith("image/")) return true;

	return false;
}

export function listAttachmentParts(
	part: gmail_v1.Schema$MessagePart | undefined,
): AttachmentPart[] {
	if (!part) return [];

	if (part.parts?.length) {
		return part.parts.flatMap((child) => listAttachmentParts(child));
	}

	if (!isAttachmentPart(part)) return [];

	return [
		{
			filename: part.filename?.trim() || null,
			mimeType: part.mimeType || "application/octet-stream",
			size: part.body?.size ?? null,
			attachmentId: part.body?.attachmentId ?? null,
			data: part.body?.data ?? null,
		},
	];
}

function decodeBase64Url(data: string): Buffer {
	return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

function sanitizeFilename(name: string): string {
	const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
	return cleaned.slice(0, 120) || "attachment";
}

function fallbackFilename(mimeType: string, index: number): string {
	const ext = mimeType.split("/")[1]?.split("+")[0]?.replace(/[^a-z0-9]/gi, "") || "bin";
	return `attachment-${index + 1}.${ext}`;
}

async function downloadPart(
	gmail: gmail_v1.Gmail,
	messageId: string,
	part: AttachmentPart,
): Promise<Buffer> {
	if (part.data) {
		return decodeBase64Url(part.data);
	}

	if (!part.attachmentId) {
		throw new Error(
			`Gmail attachment ${part.filename ?? "(unnamed)"} has neither inline data nor an attachmentId`,
		);
	}

	const response = await gmail.users.messages.attachments.get({
		userId: "me",
		messageId,
		id: part.attachmentId,
	});

	if (!response.data.data) {
		throw new Error(
			`Gmail returned empty data for attachment ${part.filename ?? part.attachmentId}`,
		);
	}

	return decodeBase64Url(response.data.data);
}

/**
 * Downloads each file on a Gmail message, puts it in S3, and inserts an
 * `attachments` row pointing at the new email. No-op when the message has
 * no files. Caller is responsible for rolling back the email row if this throws.
 */
export async function ingestEmailAttachments(options: {
	gmail: gmail_v1.Gmail;
	message: gmail_v1.Schema$Message;
	emailId: string;
}): Promise<number> {
	const messageId = options.message.id;
	if (!messageId) return 0;

	const parts = listAttachmentParts(options.message.payload);
	if (parts.length === 0) return 0;

	const rows: (typeof attachments.$inferInsert)[] = [];

	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		const body = await downloadPart(options.gmail, messageId, part);
		const filename = part.filename || fallbackFilename(part.mimeType, index);
		const key = `emails/${messageId}/${index}-${sanitizeFilename(filename)}`;
		const { bucket } = await uploadObject({
			key,
			body,
			contentType: part.mimeType,
		});

		rows.push({
			emailId: options.emailId,
			s3Bucket: bucket,
			s3Key: key,
			contentType: part.mimeType,
			fileSizeBytes: body.length,
			originalFilename: filename,
		});
	}

	await db
		.insert(attachments)
		.values(rows)
		.onConflictDoNothing({
			target: [attachments.s3Bucket, attachments.s3Key],
		});

	return rows.length;
}
