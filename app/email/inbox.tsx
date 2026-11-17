import Link from "next/link";
import { GmailThreadLink } from "@/app/ticket-queue/_shared/gmail-thread-link";
import { OpenMailDetailsButton } from "@/app/ticket-queue/open-mail/open-mail-details-button";
import { MobileMenuButton } from "@/app/ticket-queue/shell/sidebar";
import { TicketMobileProvider } from "@/app/ticket-queue/shell/ticket-mobile";
import { FilterBar } from "./filter-bar";
import { MessageList } from "./message-list";
import { ThreadMessages } from "./thread-messages";
import { InboxListPane } from "./inbox-list-pane";
import { ThreadSideDetails } from "./thread-side-details";
import { ViewNav } from "./view-nav";
import { inboxHref } from "./params";
import type { CustomerPanel, EmailThread, InboxPage, InboxParams } from "./types";

export function EmailInbox({
	params,
	inbox,
	thread,
	customer,
}: {
	params: InboxParams;
	inbox: InboxPage;
	thread: EmailThread | null;
	customer: CustomerPanel | null;
}) {
	const threadOpen = Boolean(params.thread);

	return (
		<div className="flex min-h-0 min-w-0 flex-1">
			<InboxListPane threadOpen={threadOpen}>
				<div className="flex items-center gap-2 border-b border-zinc-200 px-3 py-2.5 lg:hidden">
					<MobileMenuButton />
					<h1 className="text-sm font-semibold text-foreground">Email</h1>
				</div>
				<ViewNav params={params} counts={inbox.counts} />
				<FilterBar params={params} />
				<MessageList params={params} inbox={inbox} />
			</InboxListPane>

			<TicketMobileProvider>
				<section
					className={`min-h-0 min-w-0 flex-1 flex-col bg-surface ${
						threadOpen ? "flex" : "hidden lg:flex"
					}`}>
					<header className="flex items-center gap-2 border-b border-zinc-200 bg-surface px-3 py-2.5 sm:px-4">
						<Link
							href={inboxHref(params, { thread: "" })}
							className="inline-flex h-8 items-center rounded-md px-2 text-[13px] font-medium text-foreground hover:bg-zinc-100 lg:hidden">
							Back
						</Link>
						<div className="min-w-0 flex-1">
							<h2 className="truncate text-[15px] font-bold text-foreground">
								<span className="mr-1 font-medium text-zinc-400">#</span>
								{thread?.subject ??
									(threadOpen ? "Conversation" : "No conversation selected")}
							</h2>
						</div>
						{thread && (
							<div className="flex shrink-0 items-center gap-2">
								<GmailThreadLink threadId={thread.threadId} label="Open in Gmail" />
								{thread.ticketId && (
									<Link
										href={`/main?ticket=${thread.ticketId}`}
										className="text-[12px] font-medium text-accent hover:underline">
										Open ticket
									</Link>
								)}
								<OpenMailDetailsButton />
							</div>
						)}
					</header>
					<div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5">
						{!threadOpen && (
							<p className="text-sm text-zinc-500">Select a conversation to read it.</p>
						)}
						{threadOpen && !thread && (
							<div>
								<p className="text-sm font-medium text-foreground">
									This conversation could not be found.
								</p>
								<p className="mt-1 text-[13px] text-zinc-500">
									It may have been removed, or the link is out of date.
								</p>
							</div>
						)}
						{thread && (
							<div className="mx-auto flex w-full max-w-3xl flex-col gap-1">
								{thread.truncated && (
									<p className="text-[12px] text-zinc-500">
										Showing the latest 200 messages in this conversation.
									</p>
								)}
								<ThreadMessages messages={thread.messages} />
							</div>
						)}
					</div>
				</section>

				{thread && <ThreadSideDetails thread={thread} customer={customer} />}
			</TicketMobileProvider>
		</div>
	);
}
