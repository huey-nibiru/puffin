/** Gmail web URL for a real thread. Web-form tickets have no mailbox thread. */
export function gmailThreadUrl(
	threadId: string | null | undefined,
	mailbox?: string | null,
): string | null {
	if (!threadId || threadId.startsWith("web-form-")) return null;
	if (!mailbox) return `https://mail.google.com/mail/u/#all/${threadId}`;
	return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(mailbox)}#all/${threadId}`;
}
