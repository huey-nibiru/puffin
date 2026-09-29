import Link from "next/link";
import { MobileMenuButton } from "@/app/ticket-queue/sidebar";
import { CustomerPanelView } from "./customer-panel";
import { FilterBar } from "./filter-bar";
import { MessageList } from "./message-list";
import { ThreadMessages } from "./thread-messages";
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
			<aside className="hidden w-52 shrink-0 flex-col border-r border-zinc-200 bg-canvas lg:flex">
				<div className="px-4 py-3">
					<h1 className="text-sm font-semibold text-foreground">Email</h1>
				</div>
				<ViewNav params={params} counts={inbox.counts} layout="stack" />
			</aside>

			<section
				className={`min-h-0 w-full min-w-0 flex-col border-r border-zinc-200 bg-surface lg:flex lg:w-[22rem] lg:shrink-0 ${
					threadOpen ? "hidden" : "flex"
				}`}>
				<div className="flex items-center gap-2 border-b border-zinc-200 px-3 py-2.5 lg:hidden">
					<MobileMenuButton />
					<h1 className="text-sm font-semibold text-foreground">Email</h1>
				</div>
				<ViewNav params={params} counts={inbox.counts} layout="chips" />
				<FilterBar params={params} />
				<MessageList params={params} inbox={inbox} />
			</section>

			<section
				className={`min-h-0 min-w-0 flex-1 flex-col bg-canvas ${
					threadOpen ? "flex" : "hidden lg:flex"
				}`}>
				<header className="flex items-center gap-2 border-b border-zinc-200 bg-surface px-3 py-2.5 sm:px-4">
					<Link
						href={inboxHref(params, { thread: "" })}
						className="inline-flex h-8 items-center rounded-md px-2 text-[13px] font-medium text-foreground hover:bg-zinc-100 lg:hidden">
						Back
					</Link>
					<div className="min-w-0 flex-1">
						<h2 className="truncate text-sm font-semibold text-foreground">
							{thread?.subject ??
								(threadOpen ? "Conversation" : "No conversation selected")}
						</h2>
					</div>
					{thread?.ticketId && (
						<Link
							href={`/main?ticket=${thread.ticketId}`}
							className="shrink-0 text-[12px] font-medium text-accent hover:underline">
							Open ticket
						</Link>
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
						<div className="mx-auto flex max-w-3xl flex-col gap-4">
							{thread.truncated && (
								<p className="text-[12px] text-zinc-500">
									Showing the latest 200 messages in this conversation.
								</p>
							)}
							<ThreadMessages messages={thread.messages} />
						</div>
					)}
				</div>
				{customer && (
					<CustomerPanelView
						customer={customer}
						className="max-h-80 shrink-0 border-t border-zinc-200 bg-surface xl:hidden"
					/>
				)}
			</section>

			{customer && (
				<CustomerPanelView
					customer={customer}
					className="hidden w-72 shrink-0 border-l border-zinc-200 bg-surface xl:flex"
				/>
			)}
		</div>
	);
}
