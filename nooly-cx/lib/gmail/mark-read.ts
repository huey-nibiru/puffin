import { getGmailClient } from "./client";
import { isSyntheticGmailThreadId } from "./send-reply";

/**
 * Clears Gmail's UNREAD label. Failures are logged and swallowed so a
 * mailbox error cannot roll back ticket promotion.
 */
export async function markGmailMessageRead(
	gmailMessageId: string | null | undefined,
	gmailThreadId?: string | null,
): Promise<void> {
	if (!gmailMessageId) return;
	if (gmailMessageId.startsWith("web-form-")) return;
	if (gmailThreadId && isSyntheticGmailThreadId(gmailThreadId)) return;

	try {
		await getGmailClient().users.messages.modify({
			userId: "me",
			id: gmailMessageId,
			requestBody: { removeLabelIds: ["UNREAD"] },
		});
	} catch (error) {
		console.error(
			`[gmail] failed to mark message ${gmailMessageId} as read`,
			error,
		);
	}
}
