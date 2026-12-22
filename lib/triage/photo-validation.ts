import Anthropic from "@anthropic-ai/sdk";

import type { DamagePhotoStatus } from "@/lib/triage/damage-intake";

export const MAX_PHOTO_BYTES = 7 * 1024 * 1024;

export type ReviewableAttachment = {
	id: string;
	contentType: string;
	fileSizeBytes: number | null;
	body: Buffer;
};

export type PhotoValidationResult = {
	status: DamagePhotoStatus;
	reason: string;
	attachmentIds: string[];
};

const anthropic = new Anthropic();

export function isImageAttachment(contentType: string): boolean {
	return contentType.toLowerCase().startsWith("image/");
}

export function classifyAttachmentEvidence(
	files: Array<{ contentType: string; fileSizeBytes: number | null }>,
): "images" | "non_image_only" | "none" {
	if (!files.length) return "none";
	if (files.some((file) => isImageAttachment(file.contentType))) return "images";
	return "non_image_only";
}

export async function validateDamagePhotos(input: {
	emailText: string;
	images: ReviewableAttachment[];
	evidence: "images" | "non_image_only" | "none";
}): Promise<PhotoValidationResult> {
	if (input.evidence === "none") {
		return {
			status: "missing_photo",
			reason: "No photo was attached.",
			attachmentIds: [],
		};
	}
	if (input.evidence === "non_image_only" || input.images.length === 0) {
		return {
			status: "missing_photo",
			reason: "The only files were not photos. Ask for a photo of the bottle or box.",
			attachmentIds: [],
		};
	}

	const usable = input.images.filter(
		(image) =>
			image.body.length > 0 &&
			image.body.length <= MAX_PHOTO_BYTES &&
			isImageAttachment(image.contentType),
	);
	if (!usable.length) {
		return {
			status: "unusable_photo",
			reason: "The attached image was too large or empty to review.",
			attachmentIds: input.images.map((image) => image.id),
		};
	}

	try {
		const response = await anthropic.messages.create({
			model: "claude-sonnet-5",
			max_tokens: 400,
			thinking: { type: "disabled" },
			system:
				"You review customer photos for a syrup brand. Decide if damage is visible. Fill-level: Almond Croissant and Blueberry Pancake can sit high. Sticky neck, syrup in the box, broken glass, leak, or crushed bottle is damage. Never say damage is confirmed unless you reviewed a photo.",
			tools: [
				{
					name: "submit_photo_review",
					description: "Submit the damage photo review.",
					input_schema: {
						type: "object",
						properties: {
							status: {
								type: "string",
								enum: [
									"unusable_photo",
									"damage_visible",
									"not_damage",
									"needs_human",
								],
							},
							reason: { type: "string" },
						},
						required: ["status", "reason"],
					},
				},
			],
			tool_choice: { type: "tool", name: "submit_photo_review" },
			messages: [
				{
					role: "user",
					content: [
						{
							type: "text",
							text: `Customer email:\n${input.emailText || "(no body)"}`,
						},
						...usable.map((image) => ({
							type: "image" as const,
							source: {
								type: "base64" as const,
								media_type: mediaType(image.contentType),
								data: image.body.toString("base64"),
							},
						})),
					],
				},
			],
		});
		const toolUse = response.content.find(
			(block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
		);
		const payload = (toolUse?.input ?? {}) as {
			status?: string;
			reason?: string;
		};
		const status = isReviewedStatus(payload.status)
			? payload.status
			: "needs_human";
		return {
			status,
			reason:
				typeof payload.reason === "string" && payload.reason.trim()
					? payload.reason.trim()
					: "Photo review finished.",
			attachmentIds: usable.map((image) => image.id),
		};
	} catch {
		return {
			status: "needs_human",
			reason: "The photo could not be reviewed automatically.",
			attachmentIds: usable.map((image) => image.id),
		};
	}
}

function mediaType(
	contentType: string,
): "image/jpeg" | "image/png" | "image/gif" | "image/webp" {
	const value = contentType.toLowerCase();
	if (value.includes("png")) return "image/png";
	if (value.includes("gif")) return "image/gif";
	if (value.includes("webp")) return "image/webp";
	return "image/jpeg";
}

function isReviewedStatus(
	value: string | undefined,
): value is Exclude<DamagePhotoStatus, "missing_photo"> {
	return (
		value === "unusable_photo" ||
		value === "damage_visible" ||
		value === "not_damage" ||
		value === "needs_human"
	);
}
