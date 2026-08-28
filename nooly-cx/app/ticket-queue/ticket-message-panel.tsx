"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { formatReceivedAt } from "./format";
import { TicketReplyComposer } from "./ticket-reply-composer";
import type { TicketThreadMessage } from "./queue-types";

const MIN_REPLY_HEIGHT = 220;
const MIN_MESSAGES_HEIGHT = 140;
const DEFAULT_REPLY_HEIGHT = 280;
const REPLY_HEIGHT_KEY = "nooly-reply-pane-height";

type TicketMessagePanelProps = {
	ticketId: string;
	customerName: string | null;
	customerEmail: string;
	messages: TicketThreadMessage[];
	replyDraft: string | null;
};

export function TicketMessagePanel({
	ticketId,
	customerName,
	customerEmail,
	messages,
	replyDraft,
}: TicketMessagePanelProps) {
	const name = customerName ?? customerEmail;
	const bottomRef = useRef<HTMLDivElement>(null);
	const splitRef = useRef<HTMLDivElement>(null);
	const replyHeightRef = useRef(DEFAULT_REPLY_HEIGHT);
	const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);
	const [replyHeight, setReplyHeight] = useState(DEFAULT_REPLY_HEIGHT);
	const [dragging, setDragging] = useState(false);

	useEffect(() => {
		const stored = Number(window.localStorage.getItem(REPLY_HEIGHT_KEY));
		if (Number.isFinite(stored) && stored >= MIN_REPLY_HEIGHT) {
			const next = clampReplyHeight(stored, splitRef.current);
			replyHeightRef.current = next;
			setReplyHeight(next);
		}
	}, []);

	useEffect(() => {
		bottomRef.current?.scrollIntoView({ block: "end" });
	}, [messages.length, ticketId]);

	const persistHeight = useCallback((height: number) => {
		window.localStorage.setItem(REPLY_HEIGHT_KEY, String(height));
	}, []);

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
		dragRef.current = { startY: event.clientY, startHeight: replyHeightRef.current };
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
		const next = applyHeight(DEFAULT_REPLY_HEIGHT);
		persistHeight(next);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col bg-white">
			<div className="flex shrink-0 items-center gap-3 border-b border-zinc-200 px-6 py-3">
				<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-600">
					{initials(name)}
				</span>
				<div className="min-w-0">
					<p className="truncate text-sm font-semibold tracking-tight text-zinc-900">
						{name}
					</p>
					<p className="truncate text-[12px] text-zinc-400">{customerEmail}</p>
				</div>
			</div>

			<div ref={splitRef} className="flex min-h-0 flex-1 flex-col">
				<div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
					<div className="mx-auto flex max-w-3xl flex-col">
						{messages.length === 0 ? (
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
								/>
							))
						)}
						<div ref={bottomRef} />
					</div>
				</div>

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
					className={`flex h-3 shrink-0 cursor-ns-resize items-center justify-center border-t border-zinc-200 bg-white ${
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
						replyDraft={replyDraft}
					/>
				</div>
			</div>
		</div>
	);
}

function ThreadMessage({
	message,
	customerName,
	showDivider,
}: {
	message: TicketThreadMessage;
	customerName: string;
	showDivider: boolean;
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
					{initials(sender)}
				</span>
				<div className="min-w-0 flex-1">
					<div className="flex items-baseline justify-between gap-3">
						<p className="truncate text-[13px] font-semibold text-zinc-900">
							{sender}
						</p>
						<p className="shrink-0 text-[11px] text-zinc-400">
							{formatReceivedAt(message.sentAt)}
						</p>
					</div>
					{message.html ? (
						<div
							className="mt-1.5 text-[14px] leading-6 text-zinc-700 [&_a]:text-blue-600 [&_a]:underline [&_b]:font-bold [&_em]:italic [&_i]:italic [&_strong]:font-bold [&_u]:underline"
							dangerouslySetInnerHTML={{ __html: message.html }}
						/>
					) : message.body ? (
						<p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-6 text-zinc-700">
							{message.body}
						</p>
					) : null}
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
				</div>
			</div>
		</div>
	);
}

function initials(name: string) {
	return name
		.split(/[\s@.]+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase())
		.join("");
}

function clampReplyHeight(height: number, split: HTMLDivElement | null) {
	const max = split
		? Math.max(MIN_REPLY_HEIGHT, split.clientHeight - MIN_MESSAGES_HEIGHT)
		: Number.POSITIVE_INFINITY;
	return Math.min(max, Math.max(MIN_REPLY_HEIGHT, height));
}
