import { eq, or } from "drizzle-orm";

import { db } from "@/db";
import { attachments, tickets } from "@/db/schema";
import { downloadObject } from "@/lib/s3/client";
import { currentBrand } from "@/lib/workspace";
import {
	decideDamageIntake,
	formatOrderLinesForIntake,
	looksLikeDamage,
	photoRequestDraft,
	whichBottlesDraft,
	type DamageIntakeState,
} from "@/lib/triage/damage-intake";
import {
	classifyAttachmentEvidence,
	isImageAttachment,
	MAX_PHOTO_BYTES,
	validateDamagePhotos,
	type ReviewableAttachment,
} from "@/lib/triage/photo-validation";
import { payloadForUnits } from "@/lib/triage/proposal-units";
import type { ShopifyOrder } from "@/lib/shopify/orders";

export async function runDamageIntake(input: {
	ticketId: string;
	emailId: string;
	emailText: string;
	customerName: string | null;
	order: ShopifyOrder | null;
	category: string | null;
}): Promise<{
	intake: DamageIntakeState | null;
	proposedAction:
		| "send_info_reply"
		| "issue_replacement"
		| "issue_refund"
		| "escalate_to_human"
		| null;
	replyDraft: string | null;
	payload: Record<string, unknown>;
}> {
	if (input.category !== "damaged_item" && !looksLikeDamage(input.emailText)) {
		return {
			intake: null,
			proposedAction: null,
			replyDraft: null,
			payload: {},
		};
	}

	const files = await db
		.select({
			id: attachments.id,
			s3Bucket: attachments.s3Bucket,
			s3Key: attachments.s3Key,
			contentType: attachments.contentType,
			fileSizeBytes: attachments.fileSizeBytes,
		})
		.from(attachments)
		.where(
			or(
				eq(attachments.ticketId, input.ticketId),
				eq(attachments.emailId, input.emailId),
			),
		);

	const evidence = classifyAttachmentEvidence(files);
	const images: ReviewableAttachment[] = [];
	if (evidence === "images") {
		for (const file of files) {
			if (!isImageAttachment(file.contentType)) continue;
			if ((file.fileSizeBytes ?? 0) > MAX_PHOTO_BYTES) continue;
			try {
				const body = await downloadObject(file.s3Bucket, file.s3Key);
				images.push({
					id: file.id,
					contentType: file.contentType,
					fileSizeBytes: file.fileSizeBytes,
					body,
				});
			} catch {
				// Skip files that cannot be read; intake will ask for another photo.
			}
		}
	}

	const photo = await validateDamagePhotos({
		emailText: input.emailText,
		images,
		evidence,
	});
	const lines = formatOrderLinesForIntake(input.order?.lineItems ?? []);
	const decided = decideDamageIntake({
		emailText: input.emailText,
		photoStatus: photo.status,
		photoReason: photo.reason,
		attachmentIds: photo.attachmentIds,
		lines,
		matchedOrder: Boolean(input.order),
	});

	await db
		.update(tickets)
		.set({ damageIntake: decided.intake, updatedAt: new Date() })
		.where(eq(tickets.id, input.ticketId));

	const signature = currentBrand()?.signature?.trim() || "Support";
	let replyDraft: string | null = null;
	if (decided.proposedAction === "send_info_reply") {
		if (decided.intake.nextStep === "ask_which_bottles") {
			replyDraft = whichBottlesDraft({
				customerName: input.customerName,
				signature,
				lines,
				matchedOrder: Boolean(input.order),
				needPhoto:
					photo.status === "missing_photo" || photo.status === "unusable_photo",
			});
		} else {
			replyDraft = photoRequestDraft({
				customerName: input.customerName,
				signature,
				unusable: photo.status === "unusable_photo",
			});
		}
	}

	const mode =
		decided.proposedAction === "issue_refund" ? "refund" : "replace";
	const payload =
		decided.proposedAction === "issue_refund" ||
		decided.proposedAction === "issue_replacement"
			? payloadForUnits(decided.proposedAction, decided.namedUnits)
			: {};

	return {
		intake: decided.intake,
		proposedAction: decided.proposedAction,
		replyDraft,
		payload,
	};
}
