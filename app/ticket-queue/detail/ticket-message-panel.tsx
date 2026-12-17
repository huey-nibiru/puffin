"use client";

import {
	memo,
	Suspense,
	use,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type PointerEvent,
	type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageBody as IsolatedEmailBody } from "@/app/email/message-body";
import { RecipientLines } from "@/app/email/recipient-lines";
import { replyAllCc } from "@/lib/mail/recipients";
import { sanitizeEmailHtml } from "@/app/email/sanitize-html";
import { formatAssigneeName, formatInitials, formatReceivedAt } from "../_shared/format";
import { ChevronLeftIcon } from "../_shared/icons";
import { MobileMenuButton } from "../shell/sidebar-client";
import { CopyTicketLinkButton } from "./copy-ticket-link-button";
import { TicketAssignment } from "./ticket-assignment";
import { useTicketMobile } from "../shell/ticket-mobile";
import { TicketOverflowMenu } from "./ticket-overflow-menu";
import { TicketReplyComposer } from "./ticket-reply-composer";
import { TicketStatusMenu } from "./ticket-status-menu";
import type {
	CustomerRecentOrder,
	TicketAssignee,
	TicketRemark,
	ThreadRich,
	TicketThreadMessage,
	TicketView,
} from "../_shared/queue-types";

type MessagePane = "messages" | "remarks";

const MIN_REPLY_HEIGHT = 220;
const MIN_REPLY_HEIGHT_MOBILE = 140;
const MIN_MESSAGES_HEIGHT = 140;
const MIN_MESSAGES_HEIGHT_MOBILE = 100;
const DEFAULT_REPLY_HEIGHT = 280;
const DEFAULT_REPLY_HEIGHT_MOBILE = 180;
const REPLY_HEIGHT_KEY = "nooly-reply-pane-height";
const MOBILE_BREAKPOINT = 1024;

function isMobileViewport() {
	return window.innerWidth < MOBILE_BREAKPOINT;
}

function minReplyHeight() {
	return isMobileViewport() ? MIN_REPLY_HEIGHT_MOBILE : MIN_REPLY_HEIGHT;
}

function minMessagesHeight() {
	return isMobileViewport() ? MIN_MESSAGES_HEIGHT_MOBILE : MIN_MESSAGES_HEIGHT;
}

function defaultReplyHeight() {
	return isMobileViewport() ? DEFAULT_REPLY_HEIGHT_MOBILE : DEFAULT_REPLY_HEIGHT;
}

type TicketMessagePanelProps = {
	ticketId: string;
	customerName: string | null;
	customerEmail: string;
	messages: TicketThreadMessage[];
	threadRich: Promise<ThreadRich>;
	remarks: TicketRemark[];
	replyDraft: string | null;
	canEdit: boolean;
	assignedTo: TicketAssignee | null;
	currentUserId: string | null;
	currentUserRole: "admin" | "agent" | null;
	assignableUsers: TicketAssignee[];
	ticketStatus: TicketView;
	gmailUrl: string | null;
	shopifyOrderId: string | null;
	shopifyCustomerEmail: string | null;
	recentOrders: CustomerRecentOrder[];
	backHref: string;
};

export function TicketMessagePanel({
	ticketId,
	customerName,
	customerEmail,
	messages,
	threadRich,
	remarks,
	replyDraft,
	canEdit,
	assignedTo,
	currentUserId,
	currentUserRole,
	assignableUsers,
	ticketStatus,
	gmailUrl,
	shopifyOrderId,
	shopifyCustomerEmail,
	recentOrders,
	backHref,
}: TicketMessagePanelProps) {
	const router = useRouter();
	const { openDetails } = useTicketMobile();
	const name = customerName ?? customerEmail;
	const [pane, setPane] = useState<MessagePane>("messages");
	const [paneTicketId, setPaneTicketId] = useState(ticketId);
	if (paneTicketId !== ticketId) {
		setPaneTicketId(ticketId);
		setPane("messages");
	}
	const bottomRef = useRef<HTMLDivElement>(null);
	const splitRef = useRef<HTMLDivElement>(null);
	const replyHeightRef = useRef(DEFAULT_REPLY_HEIGHT);
	const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);
	const [replyHeight, setReplyHeight] = useState(DEFAULT_REPLY_HEIGHT);
	const [dragging, setDragging] = useState(false);

	const threadCursorRef = useRef(threadCursor(messages));
	threadCursorRef.current = threadCursor(messages);
	const inboundCursorRef = useRef(inboundCursor(messages));
	inboundCursorRef.current = inboundCursor(messages);
	const pendingRefreshRef = useRef(false);

	useEffect(() => {
		function onFocusReply() {
			setPane("messages");
		}
		window.addEventListener("nooly:focus-reply", onFocusReply);
		return () => window.removeEventListener("nooly:focus-reply", onFocusReply);
	}, []);

	useEffect(() => {
		function flushRefresh() {
			if (document.hidden) {
				pendingRefreshRef.current = true;
				return;
			}
			pendingRefreshRef.current = false;
			router.refresh();
		}

		function onVisible() {
			if (!document.hidden && pendingRefreshRef.current) {
				flushRefresh();
			}
		}

		const source = new EventSource(`/api/tickets/${ticketId}/thread-stream`);

		function onThread(event: MessageEvent) {
			try {
				const data = JSON.parse(event.data) as {
					key?: string;
					inboundCount?: number;
					latestInboundAt?: string | null;
				};
				if (
					assignedTo?.id === currentUserId &&
					typeof data.inboundCount === "number" &&
					data.inboundCount > inboundCursorRef.current.count
				) {
					inboundCursorRef.current = {
						count: data.inboundCount,
						latestAt: data.latestInboundAt ?? null,
					};
					window.dispatchEvent(
						new CustomEvent("nooly:inbound-message", {
							detail: {
								ticketId,
								latestInboundAt: data.latestInboundAt ?? null,
							},
						}),
					);
				}
				if (!data.key || data.key === threadCursorRef.current) return;
				threadCursorRef.current = data.key;
				flushRefresh();
			} catch {
				// Ignore a malformed event and keep listening.
			}
		}

		function onTicket() {
			flushRefresh();
		}

		source.addEventListener("thread", onThread);
		source.addEventListener("ticket", onTicket);
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			source.removeEventListener("thread", onThread);
			source.removeEventListener("ticket", onTicket);
			source.close();
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [ticketId, router, assignedTo?.id, currentUserId]);

	useEffect(() => {
		const stored = Number(window.localStorage.getItem(REPLY_HEIGHT_KEY));
		const minimum = minReplyHeight();
		if (Number.isFinite(stored) && stored >= minimum) {
			const next = clampReplyHeight(stored, splitRef.current);
			replyHeightRef.current = next;
			setReplyHeight(next);
		} else {
			const next = clampReplyHeight(defaultReplyHeight(), splitRef.current);
			replyHeightRef.current = next;
			setReplyHeight(next);
		}
	}, []);

	useEffect(() => {
		const messagesEl = splitRef.current?.firstElementChild;
		if (messagesEl instanceof HTMLElement) {
			messagesEl.scrollTop = messagesEl.scrollHeight;
		} else {
			bottomRef.current?.scrollIntoView({ block: "nearest" });
		}
	}, [messages.length, remarks.length, ticketId, pane]);

	const persistHeight = useCallback((height: number) => {
		window.localStorage.setItem(REPLY_HEIGHT_KEY, String(height));
	}, []);
	const closed = ticketStatus === "closed";
	const canReply = Boolean(
		!closed &&
			canEdit &&
			assignedTo &&
			currentUserId &&
			assignedTo.id === currentUserId,
	);
	const showComposer = !closed && (pane === "remarks" ? canEdit : canReply);

	useEffect(() => {
		function onResize() {
			const next = clampReplyHeight(replyHeightRef.current, splitRef.current);
			replyHeightRef.current = next;
			setReplyHeight(next);
		}
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, []);

	function applyHeight(height: number) {
		const next = clampReplyHeight(height, splitRef.current);
		replyHeightRef.current = next;
		setReplyHeight(next);
		return next;
	}

	function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
		event.preventDefault();
		dragRef.current = {
			startY: event.clientY,
			startHeight: replyHeightRef.current,
		};
		setDragging(true);
		event.currentTarget.setPointerCapture(event.pointerId);
		document.body.style.cursor = "ns-resize";
		document.body.style.userSelect = "none";
	}

	function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
		if (!dragRef.current) return;
		const delta = dragRef.current.startY - event.clientY;
		applyHeight(dragRef.current.startHeight + delta);
	}

	function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
		if (!dragRef.current) return;
		dragRef.current = null;
		setDragging(false);
		event.currentTarget.releasePointerCapture(event.pointerId);
		document.body.style.cursor = "";
		document.body.style.userSelect = "";
		persistHeight(replyHeightRef.current);
	}

	function handleDoubleClick() {
		const next = applyHeight(defaultReplyHeight());
		persistHeight(next);
	}

	return (
		<div className="ticket-message-panel flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
			<div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-1 lg:px-6">
				<div className="flex min-w-0 items-center gap-1.5">
					<MobileMenuButton />
					<Link
						href={backHref}
						aria-label="Back to queue"
						className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 lg:hidden">
						<ChevronLeftIcon className="h-4 w-4" />
					</Link>
					<h1 className="min-w-0 truncate text-base font-semibold tracking-tight text-foreground lg:text-lg">
						{name}
					</h1>
				</div>
				<div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
					<TicketAssignment
						ticketId={ticketId}
						assignedTo={assignedTo}
						currentUserId={currentUserId}
						currentUserRole={currentUserRole}
						assignableUsers={assignableUsers}
					/>
					<TicketStatusMenu
						ticketId={ticketId}
						status={ticketStatus}
						assignedTo={assignedTo}
						currentUserId={currentUserId}
						currentUserRole={currentUserRole}
					/>
					<CopyTicketLinkButton ticketId={ticketId} />
					<TicketOverflowMenu
						ticketId={ticketId}
						status={ticketStatus}
						assignedTo={assignedTo}
						currentUserId={currentUserId}
						currentUserRole={currentUserRole}
						assignableUsers={assignableUsers}
						canEdit={canEdit}
						gmailUrl={gmailUrl}
						shopifyOrderId={shopifyOrderId}
						shopifyCustomerEmail={shopifyCustomerEmail}
						customerEmail={customerEmail}
						recentOrders={recentOrders}
					/>
					<button
						type="button"
						onClick={openDetails}
						className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[12px] font-medium text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 lg:hidden">
						Details
					</button>
				</div>
			</div>
			<div
				role="tablist"
				aria-label="Conversation view"
				className="flex shrink-0 gap-1 border-b border-zinc-200 px-4 lg:px-6">
				<PaneTab
					selected={pane === "messages"}
					onSelect={() => setPane("messages")}>
					Messages
				</PaneTab>
				<PaneTab
					selected={pane === "remarks"}
					onSelect={() => setPane("remarks")}
					highlight>
					Remarks
					{remarks.length > 0 ? (
						<span className="ml-1.5 text-[11px] text-violet-400">
							{remarks.length}
						</span>
					) : null}
				</PaneTab>
			</div>

			<div ref={splitRef} className="flex min-h-0 flex-1 flex-col">
				<div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 lg:px-6 lg:py-5">
					<div className="mx-auto flex max-w-3xl flex-col">
						{pane === "messages" ? (
							messages.length === 0 ? (
								<p className="py-12 text-center text-sm text-zinc-400">
									No messages on file.
								</p>
							) : (
								messages.map((message, index) => (
									<ThreadMessage
										key={message.id}
										message={message}
										customerName={name}
										showDivider={index < messages.length - 1}
										threadRich={threadRich}
									/>
								))
							)
						) : remarks.length === 0 ? (
							<p className="py-12 text-center text-sm text-zinc-400">
								No remarks on this ticket yet.
							</p>
						) : (
							<div className="flex flex-col gap-3">
								{remarks.map((remark) => (
									<RemarkEntry key={remark.id} remark={remark} />
								))}
							</div>
						)}
						<div ref={bottomRef} />
					</div>
				</div>

				{showComposer ? (
					<>
						<div
							role="separator"
							aria-orientation="horizontal"
							aria-label="Resize reply"
							aria-valuenow={Math.round(replyHeight)}
							tabIndex={0}
							onPointerDown={handlePointerDown}
							onPointerMove={handlePointerMove}
							onPointerUp={handlePointerUp}
							onPointerCancel={handlePointerUp}
							onDoubleClick={handleDoubleClick}
							onKeyDown={(event) => {
								if (event.key === "ArrowUp") {
									event.preventDefault();
									persistHeight(applyHeight(replyHeightRef.current + 24));
								}
								if (event.key === "ArrowDown") {
									event.preventDefault();
									persistHeight(applyHeight(replyHeightRef.current - 24));
								}
							}}
							className={`flex h-3 shrink-0 cursor-ns-resize items-center justify-center border-t border-zinc-200 bg-surface ${
								dragging ? "bg-zinc-50" : "hover:bg-zinc-50"
							}`}>
							<span
								className={`h-1 w-10 rounded-full ${
									dragging ? "bg-zinc-400" : "bg-zinc-300"
								}`}
							/>
						</div>

						<div
							className="min-h-0 shrink-0 overflow-hidden"
							style={{ height: replyHeight }}>
							<TicketReplyComposer
								ticketId={ticketId}
								customerName={customerName}
								customerEmail={customerEmail}
								defaultCc={replyAllCc(customerEmail, messages)}
								replyDraft={replyDraft}
								mode={pane === "remarks" ? "remark" : "reply"}
							/>
						</div>
					</>
				) : (
					<div className="shrink-0 border-t border-zinc-200 px-6 py-3">
						<p className="text-center text-[13px] text-zinc-400">
							{closed
								? "This ticket is closed."
								: pane === "messages" && assignedTo
									? `Assigned to ${formatAssigneeName(assignedTo)}. Only they can reply.`
									: assignedTo
										? `Assigned to ${formatAssigneeName(assignedTo)}. Only they or an admin can make changes.`
										: "Assign this ticket to send a reply or add a remark."}
						</p>
					</div>
				)}
			</div>
		</div>
	);
}

function PaneTab({
	selected,
	onSelect,
	highlight = false,
	children,
}: {
	selected: boolean;
	onSelect: () => void;
	highlight?: boolean;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			role="tab"
			aria-selected={selected}
			onClick={onSelect}
			className={`-mb-px border-b-2 px-2.5 py-2 text-[13px] font-medium transition-colors ${
				highlight
					? selected
						? "rounded-t-md border-violet-400 bg-violet-50 text-violet-800"
						: "rounded-t-md border-transparent bg-violet-50 text-violet-600 hover:bg-violet-100 hover:text-violet-800"
					: selected
						? "border-foreground text-foreground"
						: "border-transparent text-zinc-400 hover:text-zinc-700"
			}`}>
			{children}
		</button>
	);
}

const RemarkEntry = memo(function RemarkEntry({
	remark,
}: {
	remark: TicketRemark;
}) {
	const author = remark.authorName ?? "Internal remark";

	return (
		<div className="rounded-xl bg-violet-50/50 px-4 py-3">
			<div className="flex gap-3">
				<span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-200/80 text-[11px] font-semibold text-violet-800">
					{formatInitials(author)}
				</span>
				<div className="min-w-0 flex-1">
					<div className="flex items-baseline justify-between gap-3">
						<p className="truncate text-[13px] font-semibold text-foreground">
							{author}
						</p>
						{remark.createdAt && (
							<ReceivedAt value={remark.createdAt} />
						)}
					</div>
					<p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-6 text-zinc-700">
						{remark.body}
					</p>
					<p className="mt-1 text-[11px] text-zinc-400">Only visible to you</p>
				</div>
			</div>
		</div>
	);
});

const ThreadMessage = memo(function ThreadMessage({
	message,
	customerName,
	showDivider,
	threadRich,
}: {
	message: TicketThreadMessage;
	customerName: string;
	showDivider: boolean;
	threadRich: Promise<ThreadRich>;
}) {
	const isSupport = message.role === "support";
	const sender = isSupport ? "Nooly Support" : customerName;

	return (
		<div className={showDivider ? "border-b border-zinc-100 py-4" : "py-4"}>
			<div className="flex gap-3">
				<span
					className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
						isSupport ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600"
					}`}>
					{formatInitials(sender)}
				</span>
				<div className="min-w-0 flex-1">
					<div className="flex items-baseline justify-between gap-3">
						<p className="truncate text-[13px] font-semibold text-foreground">
							{sender}
						</p>
						<ReceivedAt value={message.sentAt} />
					</div>
					<RecipientLines to={message.to} cc={message.cc} bcc={message.bcc} />
					<Suspense fallback={<MessageContent message={message} />}>
						<RichMessageContent message={message} threadRich={threadRich} />
					</Suspense>
				</div>
			</div>
		</div>
	);
});

function RichMessageContent({
	message,
	threadRich,
}: {
	message: TicketThreadMessage;
	threadRich: Promise<ThreadRich>;
}) {
	const rich = use(threadRich);
	const html = rich.htmlById[message.id] ?? message.html ?? null;
	const attachments = message.attachments?.map((file) => ({
		...file,
		url: rich.urlById[file.id] ?? file.url,
	}));
	return <MessageContent message={{ ...message, html, attachments }} />;
}

function MessageContent({ message }: { message: TicketThreadMessage }) {
	return (
		<>
			<MessageBody html={message.html} body={message.body} />
			{message.attachments && message.attachments.length > 0 && (
				<ul className="mt-3 flex flex-col gap-2">
					{message.attachments.map((file) => (
						<li key={file.id}>
							{file.contentType.startsWith("image/") && file.url ? (
								<a
									href={file.url}
									target="_blank"
									rel="noreferrer"
									className="block overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
									{/* eslint-disable-next-line @next/next/no-img-element */}
									<img
										src={file.url}
										alt={file.filename}
										className="max-h-56 w-full bg-zinc-50 object-contain"
									/>
									<span className="block truncate px-3 py-1.5 text-[12px] text-zinc-500">
										{file.filename}
									</span>
								</a>
							) : file.contentType.startsWith("video/") && file.url ? (
								<div className="overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
									<video
										src={file.url}
										controls
										className="max-h-56 w-full bg-black"
									/>
									<span className="block truncate px-3 py-1.5 text-[12px] text-zinc-500">
										{file.filename}
									</span>
								</div>
							) : file.url ? (
								<a
									href={file.url}
									target="_blank"
									rel="noreferrer"
									className="inline-flex max-w-full items-center rounded-md border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[13px] text-zinc-700 hover:bg-zinc-100">
									<span className="truncate">{file.filename}</span>
								</a>
							) : (
								<span className="inline-flex max-w-full items-center rounded-md border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[13px] text-zinc-500">
									<span className="truncate">{file.filename}</span>
								</span>
							)}
						</li>
					))}
				</ul>
			)}
		</>
	);
}

function ReceivedAt({ value }: { value: string }) {
	const [label, setLabel] = useState("");

	useEffect(() => {
		setLabel(formatReceivedAt(value));
	}, [value]);

	return (
		<time dateTime={value} className="shrink-0 text-[11px] text-zinc-400">
			{label}
		</time>
	);
}

function MessageBody({
	html,
	body,
}: {
	html?: string | null;
	body: string;
}) {
	const sanitized = useMemo(
		() => (html ? sanitizeEmailHtml(html) : null),
		[html],
	);

	// Email HTML stays in a sandboxed frame so its styles and tags cannot
	// restyle or restructure the ticket page.
	if (sanitized?.html) {
		return (
			<div className="mt-1.5 min-w-0">
				<IsolatedEmailBody
					text={body}
					quotedText={null}
					html={sanitized.html}
					quotedHtml={null}
					hasRemoteImages={sanitized.hasRemoteImages}
				/>
			</div>
		);
	}

	if (body) {
		return (
			<p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-6 text-zinc-700">
				{body}
			</p>
		);
	}

	return null;
}

function threadCursor(messages: TicketThreadMessage[]) {
	if (messages.length === 0) return "0:";
	let latest = messages[0].sentAt;
	for (const message of messages) {
		if (message.sentAt > latest) latest = message.sentAt;
	}
	return `${messages.length}:${latest}`;
}

function inboundCursor(messages: TicketThreadMessage[]) {
	let count = 0;
	let latestAt: string | null = null;
	for (const message of messages) {
		if (message.role !== "customer") continue;
		count += 1;
		if (!latestAt || message.sentAt > latestAt) latestAt = message.sentAt;
	}
	return { count, latestAt };
}

function clampReplyHeight(height: number, split: HTMLDivElement | null) {
	const minReply = minReplyHeight();
	const max = split
		? Math.max(minReply, split.clientHeight - minMessagesHeight())
		: Number.POSITIVE_INFINITY;
	return Math.min(max, Math.max(minReply, height));
}
