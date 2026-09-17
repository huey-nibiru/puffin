"use server";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { auth } from "@/lib/auth";
import { sendGmailMessage } from "@/lib/gmail/send-reply";
import { formatAssigneeName } from "./format";

const FEEDBACK_TO_EMAIL = "yousefmacer@gmail.com";
const FEEDBACK_CC_EMAIL = "rachid@drinknooly.com";
const FEEDBACK_SUBJECT = "NOOLY-CX FEEDBACK";
const MAX_FEEDBACK_CHARS = 8_000;

export type SendAppFeedbackResult =
	| { ok: true }
	| { ok: false; error: string };

export async function sendAppFeedback(
	message: string,
): Promise<SendAppFeedbackResult> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}

	const body = message.trim();
	if (!body) {
		return { ok: false, error: "Write some feedback before sending." };
	}
	if (body.length > MAX_FEEDBACK_CHARS) {
		return {
			ok: false,
			error: `Keep feedback under ${MAX_FEEDBACK_CHARS.toLocaleString()} characters.`,
		};
	}

	const [agent] = await db
		.select({ name: users.name, email: users.email })
		.from(users)
		.where(eq(users.id, session.user.id))
		.limit(1);
	const agentName = formatAssigneeName({
		name: agent?.name ?? session.user.name ?? null,
		email: agent?.email ?? session.user.email ?? "",
	});
	const subject = agentName
		? `${FEEDBACK_SUBJECT} · ${agentName}`
		: FEEDBACK_SUBJECT;

	try {
		await sendGmailMessage({
			toEmail: FEEDBACK_TO_EMAIL,
			ccEmail: FEEDBACK_CC_EMAIL,
			subject,
			bodyText: body,
		});
	} catch (error) {
		console.error("[sendAppFeedback] failed to send:", error);
		return {
			ok: false,
			error:
				error instanceof Error
					? error.message
					: "Couldn't send feedback. Try again.",
		};
	}

	return { ok: true };
}
