import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { actions, replies } from "@/db/schema";
import type { ActionType } from "@/app/ticket-queue/_shared/action-types";
import { supportFromAddress } from "@/lib/gmail/send-reply";

export async function createProposedAction(options: {
	ticketId: string;
	type: ActionType;
	replyDraft: string | null;
	briefingId?: string | null;
	aiReasoning: string;
	aiConfidence: number;
	customerEmail: string;
	subject: string | null;
}): Promise<void> {
	const now = new Date();

	const [existing] = await db
		.select({ id: actions.id })
		.from(actions)
		.where(
			and(
				eq(actions.ticketId, options.ticketId),
				eq(actions.status, "pending_approval"),
			),
		)
		.limit(1);

	const actionId = existing
		? (
				await db
					.update(actions)
					.set({
						type: options.type,
						aiReasoning: options.aiReasoning,
						aiConfidence: options.aiConfidence.toFixed(3),
						updatedAt: now,
					})
					.where(eq(actions.id, existing.id))
					.returning({ id: actions.id })
			)[0].id
		: (
				await db
					.insert(actions)
					.values({
						ticketId: options.ticketId,
						type: options.type,
						status: "pending_approval",
						aiReasoning: options.aiReasoning,
						aiConfidence: options.aiConfidence.toFixed(3),
					})
					.returning({ id: actions.id })
			)[0].id;

	const draft = options.replyDraft?.trim();
	if (!draft) return;

	const [existingReply] = await db
		.select({ id: replies.id })
		.from(replies)
		.where(
			and(
				eq(replies.ticketId, options.ticketId),
				eq(replies.actionId, actionId),
				eq(replies.status, "draft"),
			),
		)
		.limit(1);

	const briefingFields = options.briefingId
		? { briefingId: options.briefingId, originalBodyText: draft }
		: {};

	if (existingReply) {
		await db
			.update(replies)
			.set({
				bodyText: draft,
				toEmail: options.customerEmail,
				updatedAt: now,
				...briefingFields,
			})
			.where(eq(replies.id, existingReply.id));
		return;
	}

	await db.insert(replies).values({
		ticketId: options.ticketId,
		actionId,
		status: "draft",
		fromEmail: supportFromAddress().email,
		toEmail: options.customerEmail,
		subject: options.subject,
		bodyText: draft,
		draftedBy: "system",
		...briefingFields,
	});
}
