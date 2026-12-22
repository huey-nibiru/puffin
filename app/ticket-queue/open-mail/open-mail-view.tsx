import Link from "next/link";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { InboxListPane } from "@/app/email/inbox-list-pane";
import { ThreadMessages } from "@/app/email/thread-messages";
import { STATUS_LABELS } from "@/app/email/params";
import { loadInbox, loadThread } from "@/app/email/queries";
import { ThreadSideDetails } from "@/app/email/thread-side-details";
import type {
	CustomerPanel,
	EmailThread,
	InboxParams,
} from "@/app/email/types";
import { db, unscopedQuery } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { currentBrand } from "@/lib/workspace";
import { isShopifyContactMailer } from "@/lib/triage/contact-form";
import {
	canEditTicket,
	canReplyToAssignedTicket,
} from "../_shared/can-edit-ticket";
import { formatAssigneeName } from "../_shared/format";
import {
	inboxMailboxLabel,
	mailThreadScope,
	openThreadClaim,
} from "./mail-scope";
import { OpenMailDetailsButton } from "./open-mail-details-button";
import { ConnectChannelBoard } from "./connect-channel-board";
import { OpenMailList } from "./open-mail-list";
import { InboxLiveScan } from "./inbox-live-scan";
import { InboxToolbar } from "./inbox-toolbar";
import { InboxThreadSlot, InboxUiProvider } from "./inbox-ui-context";
import { mailListHref, type MailListLocation } from "./open-mail-params";
import {
	INBOX_STATUSES,
	type InboxStatusId,
	type InboxTab,
} from "@/lib/conversations/inbox-ui";
import { OpenMailRemarks } from "./open-mail-remarks";
import { ResizableReplyPane } from "../detail/resizable-reply-pane";
import { getQueueStaff, getTicketThread } from "../queue/queries";
import { MobileMenuButton } from "../shell/sidebar";
import { CopyTicketLinkButton } from "../detail/copy-ticket-link-button";
import { GmailThreadLink } from "../_shared/gmail-thread-link";
import { TicketAssignment } from "../detail/ticket-assignment";
import { TicketMobileProvider } from "../shell/ticket-mobile";
import { TicketReplyComposer } from "../detail/ticket-reply-composer";
import { TicketLiveRefresh } from "./ticket-live-refresh";
import { TicketStatusMenu } from "../detail/ticket-status-menu";
import { ensureConversationTicket } from "./ensure-conversation-ticket";

const TICKET_UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function threadIdForTicket(
	ticketId: string,
): Promise<string | null> {
	if (!TICKET_UUID_RE.test(ticketId)) return null;
	const [row] = await db
		.select({ gmailThreadId: tickets.gmailThreadId })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	return row?.gmailThreadId ?? null;
}

export async function OpenMailView({
	params,
	location,
}: {
	params: InboxParams;
	location: MailListLocation;
}) {
	const plainOpen =
		location.queueView === "open" && !location.search && !location.filter;
	const claim =
		plainOpen && params.thread ? await openThreadClaim(params.thread) : "none";
	// Someone else's ticket leaves Open. A ticket you assign to yourself stays open.
	if (claim === "other") {
		redirect(mailListHref(location, params, { thread: "" }));
	}

	const scope = await mailThreadScope(location, {
		keepThreadId: claim === "self" ? params.thread : null,
	});
	if (params.thread) {
		await ensureConversationTicket(params.thread, {
			ifExists: "reuse",
			source: "open_conversation",
			revalidate: false,
		});
	}
	const [inbox, thread, staff, session, selectedMailbox] = await Promise.all([
		loadInbox({ ...params, page: 1 }, scope),
		params.thread ? loadThread(params.thread) : Promise.resolve(null),
		getQueueStaff(),
		auth(),
		location.inboxId
			? inboxMailboxLabel(location.inboxId)
			: Promise.resolve(null),
	]);
	const threadOpen = Boolean(params.thread);
	const plainEmpty =
		inbox.total === 0 &&
		location.queueView === "open" &&
		!location.search &&
		!location.filter &&
		!params.q &&
		!params.from &&
		!params.status &&
		!params.fromDate &&
		!params.toDate;
	const showBoard = plainEmpty && !threadOpen;

	const mailbox =
		selectedMailbox ??
		(location.channel === "gmail" && session?.activeWorkspaceId
			? (
					await unscopedQuery<{ gmail_mailbox: string | null }>(
						`SELECT gmail_mailbox FROM workspaces WHERE id = $1`,
						[session.activeWorkspaceId],
					)
				)[0]?.gmail_mailbox
			: null);
	const status = inboxStatus(location);
	const tab = inboxTab(location);
	const kept = { ...params, thread: "", page: 1 };
	const statusHrefs = Object.fromEntries(
		INBOX_STATUSES.map((item) => [
			item,
			mailListHref(statusLocation(item, location), kept),
		]),
	) as Record<InboxStatusId, string>;
	const statusBase = statusLocation(status, location);
	const tabHrefs: Record<InboxTab, string> = {
		mine: mailListHref(
			{ ...statusBase, queueView: "mine", unscoped: false },
			kept,
		),
		unassigned: mailListHref(
			{
				...statusBase,
				queueView: "open",
				unscoped: false,
				saved: {
					saved: "unassigned",
					assigned: "unassigned",
					name: "Unassigned",
					status: "open",
				},
				filter: {
					assigned_to: "unassigned",
					priority: "any",
					status: "open",
					category: "any",
				},
			},
			kept,
		),
		all: mailListHref(statusBase, kept),
	};

	return (
		<InboxUiProvider
			status={status}
			tab={tab}
			tabHrefs={tabHrefs}
			statusHrefs={statusHrefs}
			total={inbox.total}
			selectedThreadId={params.thread}>
			<InboxLiveScan />
			<div className="flex min-h-0 min-w-0 flex-1 flex-col">
				<InboxToolbar
					params={params}
					location={location}
					title={inboxTitle(location, mailbox)}
				/>
				<div className="flex min-h-0 min-w-0 flex-1">
					<InboxListPane threadOpen={threadOpen}>
						<div className="flex shrink-0 items-center px-3 pt-2 lg:hidden">
							<MobileMenuButton />
						</div>
						<OpenMailList
							params={{ ...params, page: 1 }}
							inbox={inbox}
							location={location}
							assignableUsers={staff.assignableUsers}
							currentUserId={session?.user?.id ?? null}
							emptyChannel={showBoard}
						/>
					</InboxListPane>
					<InboxThreadSlot threadOpen={threadOpen}>
						{showBoard ? (
							<section className="hidden min-h-0 min-w-0 flex-1 overflow-y-auto lg:block">
								<ConnectChannelBoard />
							</section>
						) : (
							<OpenThreadPane
								params={params}
								location={location}
								thread={thread}
								threadOpen={threadOpen}
								customer={null}
							/>
						)}
					</InboxThreadSlot>
				</div>
			</div>
		</InboxUiProvider>
	);
}

function inboxStatus(location: MailListLocation): InboxStatusId {
	if (location.unscoped) return "all";
	if (location.queueView === "snoozed") return "pending";
	if (location.queueView === "closed") return "resolved";
	if (location.queueView === "trash") return "hidden";
	if (location.queueView === "spam") return "spam";
	return "open";
}

function inboxTab(location: MailListLocation): InboxTab {
	if (location.queueView === "mine") return "mine";
	if (
		location.filter?.assigned_to === "unassigned" ||
		location.saved?.assigned === "unassigned"
	) {
		return "unassigned";
	}
	return "all";
}

function statusLocation(
	status: InboxStatusId,
	location: MailListLocation,
): MailListLocation {
	const queueView =
		status === "pending"
			? "snoozed"
			: status === "resolved"
				? "closed"
				: status === "hidden"
					? "trash"
					: status === "spam"
						? "spam"
						: "open";
	return {
		queueView,
		search: "",
		saved: null,
		filter: null,
		unscoped: status === "all",
		channel: location.channel,
		inboxId: location.inboxId,
		labelId: location.labelId,
	};
}

function inboxTitle(
	location: MailListLocation,
	mailbox: string | null,
): string {
	if (location.channel === "gmail") return mailbox || "Gmail";
	if (location.labelId) return "Label";
	if (location.saved?.name) return location.saved.name;
	if (location.queueView === "spam") return "Spam";
	if (location.queueView === "trash") return "Trash";
	if (location.queueView === "snoozed") return "Pending";
	if (location.queueView === "closed") return "Resolved tickets";
	if (location.unscoped) return "All conversations";
	return "Open tickets";
}

async function OpenThreadPane({
	params,
	location,
	thread,
	threadOpen,
	customer,
}: {
	params: InboxParams;
	location: MailListLocation;
	thread: EmailThread | null;
	threadOpen: boolean;
	customer: CustomerPanel | null;
}) {
	const [ticket, staff, session] = await Promise.all([
		thread?.ticketId ? getTicketThread(thread.ticketId) : Promise.resolve(null),
		thread?.ticketId ? getQueueStaff() : Promise.resolve(null),
		auth(),
	]);

	const backHref = mailListHref(location, params, { thread: "" });
	const { email: recipient, name: recipientName } = replyRecipient(
		thread,
		ticket,
	);
	const closed =
		ticket?.ticketStatus === "closed" ||
		(!ticket && thread?.queueStatus === "closed");
	const blocked =
		ticket?.ticketStatus === "spam" ||
		ticket?.ticketStatus === "trash" ||
		(!ticket &&
			(thread?.queueStatus === "spam" || thread?.queueStatus === "trash"));
	const access = {
		assignedToId: ticket?.assignedTo?.id,
		userId: session?.user?.id ?? null,
		role: session?.role ?? null,
	};
	const canEdit = ticket ? canEditTicket(access) : false;
	const canEditContents = Boolean(canEdit && ticket && !blocked && !closed);
	const replyLocked = Boolean(ticket && !canReplyToAssignedTicket(access));
	const showDetails = Boolean(thread);

	const conversation = (
		<section
			className={`min-h-0 min-w-0 flex-1 flex-col bg-transparent ${
				threadOpen ? "flex" : "hidden lg:flex"
			}`}>
			{ticket && <TicketLiveRefresh ticketId={ticket.id} />}
			{thread ? (
				<header className="flex items-center gap-2 border-b border-zinc-200/80 bg-surface/80 px-3 py-2.5 sm:px-4">
					<Link
						href={backHref}
						className="inline-flex h-8 items-center rounded-md px-2 text-[13px] font-medium text-foreground hover:bg-zinc-100 lg:hidden">
						Back
					</Link>
					<div className="min-w-0 flex-1">
						<h2 className="truncate text-[15px] font-medium text-foreground">
							{`${thread.customerName || thread.messages[0]?.fromName || "Conversation"} · ${thread.subject}`}
						</h2>
						<p className="truncate text-[12px] text-zinc-500">
							{ticket
								? `#${ticket.ticketNumber}`
								: STATUS_LABELS[thread.classificationStatus ?? "unclassified"]}
						</p>
					</div>
					{thread && (
						<div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
							{ticket && staff && (
								<TicketAssignment
									ticketId={ticket.id}
									assignedTo={ticket.assignedTo}
									currentUserId={session?.user?.id ?? null}
									currentUserRole={session?.role ?? null}
									assignableUsers={staff.assignableUsers}
								/>
							)}
							<TicketStatusMenu
								ticketId={ticket?.id ?? null}
								threadId={thread.threadId}
								status={ticket?.ticketStatus ?? thread.queueStatus ?? "open"}
								assignedTo={ticket?.assignedTo ?? null}
								currentUserId={session?.user?.id ?? null}
								currentUserRole={session?.role ?? null}
							/>
							{ticket && <CopyTicketLinkButton ticketId={ticket.id} />}
							<GmailThreadLink
								threadId={thread.threadId}
								label="Open in Gmail"
							/>
							<OpenMailDetailsButton />
						</div>
					)}
				</header>
			) : null}
			<div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5">
				{!threadOpen && <PickConversation />}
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
						{ticket && (
							<OpenMailRemarks
								ticketId={ticket.id}
								remarks={ticket.remarks}
								canEdit={canEditContents}
							/>
						)}
					</div>
				)}
			</div>
			{thread && recipient && !blocked && !closed && !replyLocked && (
				<ResizableReplyPane>
					<TicketReplyComposer
						threadId={thread.threadId}
						ticketId={ticket?.id}
						subject={thread.subject}
						canClose={canEditContents}
						customerName={recipientName}
						customerEmail={recipient}
						replyDraft={ticket?.replyDraft ?? null}
						storeName={currentBrand()?.supportFromName ?? "Support"}
					/>
				</ResizableReplyPane>
			)}
			{thread && recipient && !blocked && !closed && replyLocked && (
				<div className="shrink-0 border-t border-zinc-200 bg-surface px-4 py-3">
					<p className="text-center text-[13px] text-zinc-500">
						{ticket?.assignedTo
							? `Assigned to ${formatAssigneeName(ticket.assignedTo)}. Only they can reply.`
							: "Assign this ticket before sending a reply."}
					</p>
				</div>
			)}
			{thread && !blocked && closed && (
				<div className="shrink-0 border-t border-zinc-200 bg-surface px-4 py-3">
					<p className="text-center text-[13px] text-zinc-500">
						This ticket is closed.
					</p>
				</div>
			)}
			{thread && blocked && (
				<div className="shrink-0 border-t border-zinc-200 bg-surface px-4 py-3">
					<p className="text-center text-[13px] text-zinc-500">
						This conversation is in {ticket?.ticketStatus ?? thread.queueStatus}{" "}
						and cannot be emailed.
					</p>
				</div>
			)}
			{thread && !recipient && !blocked && !closed && (
				<div className="shrink-0 border-t border-zinc-200 bg-surface px-4 py-3">
					<p className="text-center text-[13px] text-zinc-500">
						This conversation has no customer address to reply to.
					</p>
				</div>
			)}
			<p className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 border-t border-zinc-200/70 px-4 py-2 text-[11px] text-zinc-400">
				<span>↑↓ Navigate</span>
				<span>←→ Change tab</span>
				<span>R Reply</span>
				<span>H Set pending</span>
				<span>E Resolve conversation</span>
			</p>
		</section>
	);

	if (!showDetails || !thread) {
		return conversation;
	}

	return (
		<TicketMobileProvider>
			{conversation}
			<ThreadSideDetails thread={thread} customer={customer} />
		</TicketMobileProvider>
	);
}

function PickConversation() {
	return (
		<div className="flex h-full flex-col items-center justify-center px-6 text-center">
			<svg viewBox="0 0 120 80" aria-hidden className="h-16 w-24 text-zinc-300">
				<rect
					x="28"
					y="18"
					width="64"
					height="44"
					rx="8"
					fill="none"
					stroke="currentColor"
					strokeWidth="2"
				/>
				<path
					d="M40 36h40M40 46h24"
					stroke="currentColor"
					strokeWidth="2"
					strokeLinecap="round"
				/>
			</svg>
			<h2 className="mt-4 text-[15px] font-medium text-zinc-800">
				Pick a conversation
			</h2>
			<p className="mt-1 text-[12px] text-zinc-500">
				Open one from the list to read and reply
			</p>
			<p className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-zinc-400">
				<span>↑↓ Navigate</span>
				<span>←→ Change tab</span>
				<span>R Reply</span>
			</p>
		</div>
	);
}

/** Prefer a real customer address over Shopify's contact-form mailer. */
function replyRecipient(
	thread: EmailThread | null,
	ticket: { customerEmail: string; customerName: string | null } | null,
): { email: string | null; name: string | null } {
	const candidates = [
		ticket ? { email: ticket.customerEmail, name: ticket.customerName } : null,
		thread?.customerEmail
			? { email: thread.customerEmail, name: thread.customerName }
			: null,
	].filter((value): value is { email: string; name: string | null } =>
		Boolean(value?.email),
	);
	const real = candidates.find((c) => !isShopifyContactMailer(c.email));
	return real ?? candidates[0] ?? { email: null, name: null };
}
