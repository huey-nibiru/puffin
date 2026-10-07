const SUPPORT_MAILBOX = "hello@drinknooly.com";

/** Gmail web URL for a real thread. Web-form tickets have no mailbox thread. */
export function gmailThreadUrl(threadId: string | null | undefined): string | null {
	if (!threadId || threadId.startsWith("web-form-")) return null;
	return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(SUPPORT_MAILBOX)}#all/${threadId}`;
}
