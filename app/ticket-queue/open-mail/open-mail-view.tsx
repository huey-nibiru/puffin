import Link from "next/link";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { InboxListPane } from "@/app/email/inbox-list-pane";
import { ThreadMessages } from "@/app/email/thread-messages";
import { STATUS_LABELS } from "@/app/email/params";
import { loadCustomerPanel, loadInbox, loadThread } from "@/app/email/queries";
import { ThreadSideDetails } from "@/app/email/thread-side-details";
import type { CustomerPanel, EmailThread, InboxParams } from "@/app/email/types";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { currentBrand } from "@/lib/workspace";
import { isShopifyContactMailer } from "@/lib/triage/contact-form";
import { canEditTicket, canReplyToAssignedTicket } from "../_shared/can-edit-ticket";
import { formatAssigneeName } from "../_shared/format";
import { mailThreadScope, openThreadClaim } from "./mail-scope";
import { OpenMailDetailsButton } from "./open-mail-details-button";
import { AssignmentChips } from "./assignment-chips";
import { ConnectChannelBoard } from "./connect-channel-board";
import { OpenMailList } from "./open-mail-list";
import { MailListControls } from "./mail-list-controls";
import { mailListHref, type MailListLocation } from "./open-mail-params";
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

const TICKET_UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function threadIdForTicket(ticketId: string): Promise<string | null> {
	if (!TICKET_UUID_RE.test(ticketId)) return null;
	const [row] = await db
		.select({ gmailThreadId: tickets.gmailThreadId })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	return row?.gmailThreadId ?? null;
}

const VIEW_TITLES: Record<MailListLocation["queueView"], string> = {
	mine: "My tickets",
	open: "Open tickets",
	snoozed: "Snoozed",
	closed: "Closed tickets",
	spam: "Spam",
	trash: "Trash",
	"order-updates": "Workflows",
};

function mailTitle(location: MailListLocation): string {
	if (location.search) return "Search";
	if (location.saved?.name) return location.saved.name;
	return VIEW_TITLES[location.queueView];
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
	const [inbox, thread, staff, session] = await Promise.all([
		loadInbox({ ...params, page: 1 }, scope),
		params.thread ? loadThread(params.thread) : Promise.resolve(null),
		getQueueStaff(),
		auth(),
	]);
	const customer = thread?.customerEmail
		? await loadCustomerPanel(thread.customerEmail, thread.customerName)
		: null;
	const threadOpen = Boolean(params.thread);
	const comments = location.board === "comments";
	const plainEmpty =
		!comments &&
		inbox.total === 0 &&
		location.queueView === "open" &&
		!location.search &&
		!location.filter &&
		!params.q &&
		!params.from &&
		!params.status &&
		!params.fromDate &&
		!params.toDate;
	const showBoard = (comments || plainEmpty) && !threadOpen;
	const slug = currentBrand()?.slug;
	const chatHref = slug ? `/w/${slug}/support` : null;

	return (
		<div className="flex min-h-0 min-w-0 flex-1">
			<InboxListPane threadOpen={threadOpen}>
				<div className="relative flex shrink-0 items-center gap-2 border-b border-zinc-200 px-3 py-2.5">
					<MobileMenuButton />
					<h1 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
						{showBoard ? "Conversations" : mailTitle(location)}
					</h1>
					<AssignmentChips location={location} />
					{!showBoard && (
						<MailListControls params={params} location={location} />
					)}
				</div>
				<OpenMailList
					params={{ ...params, page: 1 }}
					inbox={inbox}
					location={location}
					assignableUsers={staff.assignableUsers}
					currentUserId={session?.user?.id ?? null}
					emptyChannel={showBoard}
					chatHref={chatHref}
				/>
			</InboxListPane>
			{showBoard ? (
				<section className="hidden min-h-0 min-w-0 flex-1 overflow-y-auto bg-surface lg:block">
					<ConnectChannelBoard chatHref={chatHref} />
				</section>
			) : (
			<OpenThreadPane
				params={params}
				location={location}
				thread={thread}
				threadOpen={threadOpen}
				customer={customer}
			/>
			)}
		</div>
	);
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
	const { email: recipient, name: recipientName } = replyRecipient(thread, ticket);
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
			className={`min-h-0 min-w-0 flex-1 flex-col bg-surface ${
				threadOpen ? "flex" : "hidden lg:flex"
			}`}>
			{ticket && <TicketLiveRefresh ticketId={ticket.id} />}
			<header className="flex items-center gap-2 border-b border-zinc-200 bg-surface px-3 py-2.5 sm:px-4">
				<Link
					href={backHref}
					className="inline-flex h-8 items-center rounded-md px-2 text-[13px] font-medium text-foreground hover:bg-zinc-100 lg:hidden">
					Back
				</Link>
				<div className="min-w-0 flex-1">
					<h2 className="truncate text-[15px] font-bold text-foreground">
						<span className="mr-1 font-medium text-zinc-400">#</span>
						{thread?.subject ??
							(threadOpen ? "Conversation" : "No conversation selected")}
					</h2>
					{thread && (
						<p className="truncate text-[12px] text-zinc-500">
							{ticket
								? `Ticket · ${ticket.ticketNumber}`
								: STATUS_LABELS[thread.classificationStatus ?? "unclassified"]}
						</p>
					)}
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
						<GmailThreadLink threadId={thread.threadId} label="Open in Gmail" />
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
						This conversation is in {ticket?.ticketStatus ?? thread.queueStatus} and cannot be emailed.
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

/** Prefer a real customer address over Shopify's contact-form mailer. */
function replyRecipient(
	thread: EmailThread | null,
	ticket: { customerEmail: string; customerName: string | null } | null,
): { email: string | null; name: string | null } {
	const candidates = [
		ticket
			? { email: ticket.customerEmail, name: ticket.customerName }
			: null,
		thread?.customerEmail
			? { email: thread.customerEmail, name: thread.customerName }
			: null,
	].filter((value): value is { email: string; name: string | null } =>
		Boolean(value?.email),
	);
	const real = candidates.find((c) => !isShopifyContactMailer(c.email));
	return real ?? candidates[0] ?? { email: null, name: null };
}
