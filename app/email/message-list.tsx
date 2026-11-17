import Link from "next/link";
import { formatWaitingSince } from "@/app/ticket-queue/_shared/format";
import { GmailThreadLink } from "@/app/ticket-queue/_shared/gmail-thread-link";
import { inboxHref } from "./params";
import type { InboxPage, InboxParams } from "./types";

function PaperclipIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
			<path
				d="M6.2 8.8L9.4 5.6C10.2 4.8 11.5 4.8 12.3 5.6C13.1 6.4 13.1 7.7 12.3 8.5L8.2 12.6C6.9 13.9 4.8 13.9 3.5 12.6C2.2 11.3 2.2 9.2 3.5 7.9L7.8 3.6"
				stroke="currentColor"
				strokeWidth="1.3"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export function MessageList({
	params,
	inbox,
	toHref = inboxHref,
}: {
	params: InboxParams;
	inbox: InboxPage;
	toHref?: (params: InboxParams, patch?: Partial<InboxParams>) => string;
}) {
	const pageCount = Math.max(1, Math.ceil(inbox.total / inbox.pageSize));
	const hasFilters = Boolean(
		params.q || params.from || params.status || params.fromDate || params.toDate || params.view !== "all",
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="min-h-0 flex-1 overflow-y-auto">
				{inbox.threads.length === 0 ? (
					<div className="px-4 py-10 text-center">
						<p className="text-sm font-medium text-foreground">
							{hasFilters ? "No conversations match" : "Inbox is empty"}
						</p>
						<p className="mt-1 text-[13px] text-zinc-500">
							{hasFilters
								? "Try a different search or filter."
								: "Ingested Gmail messages will show up here."}
						</p>
					</div>
				) : (
					<ul>
						{inbox.threads.map((thread) => {
							const selected = params.thread === thread.threadId;
							const sender = thread.fromName?.trim() || thread.fromEmail;
							const initial = sender.trim().charAt(0).toUpperCase() || "?";
							return (
								<li
									key={thread.threadId}
									className={`flex items-stretch border-b border-zinc-100 ${
										selected ? "bg-selected" : "hover:bg-zinc-50"
									}`}>
									<Link
										href={toHref(params, { thread: thread.threadId })}
										aria-current={selected ? "true" : undefined}
										className="flex min-w-0 flex-1 gap-2 px-3 py-2.5">
										<span
											aria-hidden
											className="glass-avatar mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold">
											{initial}
										</span>
										<span className="min-w-0 flex-1">
											<span className="flex items-baseline justify-between gap-2">
												<span className="min-w-0 truncate text-[13px] font-bold text-foreground">
													{sender}
												</span>
												<time
													dateTime={thread.receivedAt}
													className="shrink-0 text-[11px] text-zinc-400"
													title={thread.receivedAt}>
													{formatWaitingSince(thread.receivedAt)}
												</time>
											</span>
											<span className="mt-0.5 flex items-center gap-1">
												<span className="min-w-0 flex-1 truncate text-[13px] text-foreground">
													{thread.subject}
												</span>
												{thread.hasAttachments && (
													<>
														<PaperclipIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
														<span className="sr-only">Has attachments</span>
													</>
												)}
											</span>
											<span className="mt-0.5 block truncate text-[12px] text-zinc-500">
												{thread.snippet || "No preview"}
											</span>
										</span>
									</Link>
									<GmailThreadLink
										threadId={thread.threadId}
										className="mr-2 mt-1.5 self-start"
									/>
								</li>
							);
						})}
					</ul>
				)}
			</div>
			{inbox.total > inbox.pageSize && (
				<div className="flex items-center justify-between border-t border-zinc-200 px-3 py-2 text-[12px]">
					{params.page > 1 ? (
						<Link
							href={toHref(params, { page: params.page - 1 })}
							className="font-medium text-foreground hover:underline">
							Previous
						</Link>
					) : (
						<span className="text-zinc-300">Previous</span>
					)}
					<span className="text-zinc-500">
						{params.page} / {pageCount}
					</span>
					{params.page < pageCount ? (
						<Link
							href={toHref(params, { page: params.page + 1 })}
							className="font-medium text-foreground hover:underline">
							Next
						</Link>
					) : (
						<span className="text-zinc-300">Next</span>
					)}
				</div>
			)}
		</div>
	);
}
