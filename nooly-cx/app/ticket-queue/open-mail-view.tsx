import Link from "next/link";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { CustomerPanelView } from "@/app/email/customer-panel";
import { InboxListPane } from "@/app/email/inbox-list-pane";
import { ThreadMessages } from "@/app/email/thread-messages";
import { STATUS_LABELS } from "@/app/email/params";
import { loadCustomerPanel, loadInbox, loadThread } from "@/app/email/queries";
import type { CustomerPanel, EmailThread, InboxParams } from "@/app/email/types";
import { ViewNav } from "@/app/email/view-nav";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { isShopifyContactMailer } from "@/lib/triage/contact-form";
import { canEditTicket } from "./can-edit-ticket";
import { mailThreadScope } from "./mail-scope";
import { OpenMailDetailsButton } from "./open-mail-details-button";
import { OpenMailList } from "./open-mail-list";
import { mailListHref, type MailListLocation } from "./open-mail-params";
import { OpenMailRemarks } from "./open-mail-remarks";
import { ResizableReplyPane } from "./resizable-reply-pane";
import { getQueueStaff, getTicketDetail, getTicketThread } from "./queries";
import { MobileMenuButton } from "./sidebar";
import { TicketAssignment } from "./ticket-assignment";
import { TicketDetailPanel } from "./ticket-detail-panel";
import { TicketMobileProvider } from "./ticket-mobile";
import { TicketReplyComposer } from "./ticket-reply-composer";
import { TicketStatusMenu } from "./ticket-status-menu";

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
	const scope = await mailThreadScope(location);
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
	const toHref = (current: InboxParams, patch?: Partial<InboxParams>) =>
		mailListHref(location, current, patch);

	return (
		<div className="flex min-h-0 min-w-0 flex-1">
			<InboxListPane threadOpen={threadOpen}>
				<div className="flex items-center gap-2 border-b border-zinc-200 px-3 py-2.5 lg:hidden">
					<MobileMenuButton />
					<h1 className="truncate text-sm font-semibold text-foreground">
						{mailTitle(location)}
					</h1>
				</div>
				<ViewNav
					params={params}
					counts={inbox.counts}
					toHref={toHref}
					allLabel="All"
				/>
				<OpenMailList
					params={{ ...params, page: 1 }}
					inbox={inbox}
					location={location}
					assignableUsers={staff.assignableUsers}
					currentUserId={session?.user?.id ?? null}
				/>
			</InboxListPane>
			<OpenThreadPane
				params={params}
				location={location}
				thread={thread}
				threadOpen={threadOpen}
				customer={customer}
			/>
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
	const blocked =
		ticket?.ticketStatus === "spam" || ticket?.ticketStatus === "trash";
	const canEdit = ticket
		? canEditTicket({
				assignedToId: ticket.assignedTo?.id,
				userId: session?.user?.id ?? null,
				role: session?.role ?? null,
			})
		: false;
	const canEditContents = Boolean(canEdit && ticket && !blocked);

	const conversation = (
		<section
			className={`min-h-0 min-w-0 flex-1 flex-col bg-canvas ${
				threadOpen ? "flex" : "hidden lg:flex"
			}`}>
			<header className="flex items-center gap-2 border-b border-zinc-200 bg-surface px-3 py-2.5 sm:px-4">
				<Link
					href={backHref}
					className="inline-flex h-8 items-center rounded-md px-2 text-[13px] font-medium text-foreground hover:bg-zinc-100 lg:hidden">
					Back
				</Link>
				<div className="min-w-0 flex-1">
					<h2 className="truncate text-sm font-semibold text-foreground">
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
				{ticket && staff && (
					<div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
						<TicketAssignment
							ticketId={ticket.id}
							assignedTo={ticket.assignedTo}
							currentUserId={session?.user?.id ?? null}
							currentUserRole={session?.role ?? null}
							assignableUsers={staff.assignableUsers}
						/>
						<TicketStatusMenu
							ticketId={ticket.id}
							status={ticket.ticketStatus}
							canEdit={canEdit}
							assignedTo={ticket.assignedTo}
						/>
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
					<div className="mx-auto flex max-w-3xl flex-col gap-4">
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
			{thread && recipient && !blocked && (
				<ResizableReplyPane>
					<TicketReplyComposer
						threadId={thread.threadId}
						ticketId={ticket?.id}
						subject={thread.subject}
						canClose={canEditContents}
						customerName={recipientName}
						customerEmail={recipient}
						replyDraft={ticket?.replyDraft ?? null}
					/>
				</ResizableReplyPane>
			)}
			{thread && blocked && (
				<div className="shrink-0 border-t border-zinc-200 bg-surface px-4 py-3">
					<p className="text-center text-[13px] text-zinc-500">
						This conversation is in {ticket?.ticketStatus} and cannot be emailed.
					</p>
				</div>
			)}
			{thread && !recipient && !blocked && (
				<div className="shrink-0 border-t border-zinc-200 bg-surface px-4 py-3">
					<p className="text-center text-[13px] text-zinc-500">
						This conversation has no customer address to reply to.
					</p>
				</div>
			)}
			{customer && !ticket && (
				<CustomerPanelView
					customer={customer}
					className="max-h-80 shrink-0 border-t border-zinc-200 bg-surface xl:hidden"
				/>
			)}
		</section>
	);

	if (!ticket) {
		return (
			<>
				{conversation}
				{customer && (
					<CustomerPanelView
						customer={customer}
						className="hidden w-72 shrink-0 border-l border-zinc-200 bg-surface xl:flex"
					/>
				)}
			</>
		);
	}

	return (
		<TicketMobileProvider>
			{conversation}
			<Suspense
				fallback={
					<aside className="hidden h-full w-[380px] shrink-0 border-l border-zinc-200 bg-surface-muted lg:block" />
				}>
				<OpenTicketDetails ticketId={ticket.id} canEdit={canEditContents} />
			</Suspense>
		</TicketMobileProvider>
	);
}

async function OpenTicketDetails({
	ticketId,
	canEdit,
}: {
	ticketId: string;
	canEdit: boolean;
}) {
	const [ticket, staff] = await Promise.all([
		getTicketDetail(ticketId),
		getQueueStaff(),
	]);
	if (!ticket) return null;
	return (
		<TicketDetailPanel ticket={ticket} admins={staff.admins} canEdit={canEdit} />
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
