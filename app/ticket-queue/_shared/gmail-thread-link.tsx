import { gmailThreadUrl } from "@/lib/gmail/thread-url";

export function GmailThreadLink({
	threadId,
	mailbox,
	label = "Open in Gmail",
	className,
}: {
	threadId: string | null | undefined;
	mailbox?: string | null;
	label?: string;
	className?: string;
}) {
	const href = gmailThreadUrl(threadId, mailbox);
	if (!href) return null;
	return (
		<a
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			title={label}
			aria-label={label}
			className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-zinc-100 ${className ?? ""}`}>
			<GmailMark />
		</a>
	);
}

function GmailMark() {
	return (
		<svg viewBox="0 0 48 48" aria-hidden className="h-4 w-4">
			<path fill="#4caf50" d="M45 16.2l-5 2.75-5 4.75L35 40h7c1.657 0 3-1.343 3-3V16.2z" />
			<path fill="#1e88e5" d="M3 16.2l3.614 1.71L13 23.7V40H6c-1.657 0-3-1.343-3-3V16.2z" />
			<path fill="#e53935" d="M35 11.2 24 19.45 13 11.2 12 17l1 6.7L24 31.95 35 23.7l1-6.7z" />
			<path fill="#c62828" d="M3 12.298V16.2l10 7.5V11.2L9.876 8.859C9.132 8.301 8.228 8 7.298 8h0C4.924 8 3 9.924 3 12.298z" />
			<path fill="#fbc02d" d="M45 12.298V16.2l-10 7.5V11.2l3.124-2.341C38.868 8.301 39.772 8 40.702 8h0C43.076 8 45 9.924 45 12.298z" />
		</svg>
	);
}
