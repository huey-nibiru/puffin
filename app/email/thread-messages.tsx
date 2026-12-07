"use client";

import { useState } from "react";
import { formatReceivedAt } from "@/app/ticket-queue/_shared/format";
import { MessageBody } from "./message-body";
import type { ThreadMessage } from "./types";

function formatBytes(bytes: number | null): string | null {
	if (bytes == null || bytes < 0) return null;
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function senderLabel(message: ThreadMessage): string {
	if (message.fromSupport) return "puffin";
	return message.fromName?.trim() || message.fromEmail;
}

function senderInitial(message: ThreadMessage): string {
	const label = senderLabel(message);
	const letter = label.trim().charAt(0).toUpperCase();
	return letter || "?";
}

function MessageCard({
	message,
	showSubject,
}: {
	message: ThreadMessage;
	showSubject: boolean;
}) {
	const support = message.fromSupport;
	return (
		<article className="group flex gap-2 rounded-lg px-2 py-1.5 hover:bg-zinc-100/80 dark:hover:bg-white/[0.04]">
			<span
				aria-hidden
				className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white ${
					support ? "bg-[#171513]" : "bg-accent"
				}`}>
				{senderInitial(message)}
			</span>
			<div className="min-w-0 flex-1">
				<header className="flex items-baseline gap-2">
					<p className="min-w-0 truncate text-[15px] font-bold text-foreground">
						{senderLabel(message)}
					</p>
					{message.fromName && !support && (
						<span className="hidden min-w-0 truncate text-[12px] text-zinc-500 sm:inline">
							{message.fromEmail}
						</span>
					)}
					<time
						dateTime={message.sentAt}
						className="shrink-0 text-[12px] text-zinc-500">
						{formatReceivedAt(message.sentAt)}
					</time>
				</header>
				{message.toEmail && (
					<p className="truncate text-[12px] text-zinc-500">
						To: {message.toEmail}
					</p>
				)}
				{showSubject && message.subject && (
					<p className="truncate text-[13px] text-foreground">
						Subject: {message.subject}
					</p>
				)}
				<div className="mt-0.5 text-[15px] leading-6 text-foreground">
					<MessageBody
						text={message.text}
						quotedText={message.quotedText}
						html={message.html}
						quotedHtml={message.quotedHtml}
						hasRemoteImages={message.hasRemoteImages}
					/>
				</div>
				{message.attachments.length > 0 && (
					<ul className="mt-2 space-y-1.5">
						{message.attachments.map((file) => {
							const size = formatBytes(file.sizeBytes);
							const meta = [file.contentType, size].filter(Boolean).join(" · ");
							return (
								<li
									key={file.id}
									className="flex items-center justify-between gap-3 text-[12px]">
									<span className="min-w-0">
										<span className="block truncate font-medium text-foreground">
											{file.filename}
										</span>
										<span className="text-zinc-500">{meta}</span>
									</span>
									{file.url ? (
										<a
											href={file.url}
											target="_blank"
											rel="noreferrer"
											className="shrink-0 font-medium text-accent hover:underline">
											{file.contentType.startsWith("image/")
												? "Preview"
												: "Download"}
										</a>
									) : (
										<span className="shrink-0 text-zinc-400">Unavailable</span>
									)}
								</li>
							);
						})}
					</ul>
				)}
			</div>
		</article>
	);
}

export function ThreadMessages({
	messages,
	defaultExpanded = true,
}: {
	messages: ThreadMessage[];
	/** When false, hide all but the latest message until expanded. Default shows the full thread. */
	defaultExpanded?: boolean;
}) {
	const [expanded, setExpanded] = useState(defaultExpanded);
	const collapse = !expanded && messages.length > 2;
	const hidden = collapse ? messages.slice(0, -1) : [];
	const visible = collapse ? messages.slice(-1) : messages;
	const firstSubject =
		messages.find((message) => message.subject)?.subject ?? null;

	return (
		<div className="space-y-1">
			{hidden.length > 0 && (
				<button
					type="button"
					onClick={() => setExpanded(true)}
					className="w-full rounded-lg border border-dashed border-zinc-300 px-3 py-2 text-[13px] font-medium text-zinc-600 hover:bg-zinc-50">
					Show {hidden.length} earlier{" "}
					{hidden.length === 1 ? "message" : "messages"}
				</button>
			)}
			{visible.map((message) => (
				<MessageCard
					key={message.id}
					message={message}
					showSubject={Boolean(
						message.subject && message.subject !== firstSubject,
					)}
				/>
			))}
			{expanded && messages.length > 2 && (
				<button
					type="button"
					onClick={() => setExpanded(false)}
					className="text-[12px] font-medium text-zinc-500 hover:text-foreground">
					Collapse earlier messages
				</button>
			)}
		</div>
	);
}
