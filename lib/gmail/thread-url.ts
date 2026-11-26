import { currentBrand } from "@/lib/workspace";

/** Gmail web URL for a real thread. Web-form tickets have no mailbox thread. */
export function gmailThreadUrl(
	threadId: string | null | undefined,
): string | null {
	if (!threadId || threadId.startsWith("web-form-")) return null;
	const mailbox = currentBrand()?.gmailMailbox || currentBrand()?.supportFromEmail;
	if (!mailbox) return `https://mail.google.com/mail/u/#all/${threadId}`;
	return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(mailbox)}#all/${threadId}`;
}
