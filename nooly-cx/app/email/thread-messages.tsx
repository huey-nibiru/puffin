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
	if (message.fromSupport) return "Nooly";
	return message.fromName?.trim() || message.fromEmail;
}

function MessageCard({ message, showSubject }: { message: ThreadMessage; showSubject: boolean }) {
	return (
		<article className="rounded-xl border border-zinc-200 bg-surface px-4 py-3">
			<header className="mb-3 space-y-0.5 text-[12px] text-zinc-500">
				<div className="flex items-baseline justify-between gap-3">
					<p className="min-w-0 truncate text-[13px] font-medium text-foreground">
						{senderLabel(message)}
						{message.fromName && !message.fromSupport && (
							<span className="ml-1.5 font-normal text-zinc-500">
								{message.fromEmail}
							</span>
						)}
					</p>
					<time dateTime={message.sentAt} className="shrink-0">
						{formatReceivedAt(message.sentAt)}
					</time>
				</div>
				{message.toEmail && <p className="truncate">To: {message.toEmail}</p>}
				{showSubject && message.subject && (
					<p className="truncate text-foreground">Subject: {message.subject}</p>
				)}
			</header>
			<MessageBody
				text={message.text}
				quotedText={message.quotedText}
				html={message.html}
				quotedHtml={message.quotedHtml}
				hasRemoteImages={message.hasRemoteImages}
			/>
			{message.attachments.length > 0 && (
				<ul className="mt-3 space-y-1.5 border-t border-zinc-100 pt-3">
					{message.attachments.map((file) => {
						const size = formatBytes(file.sizeBytes);
						const meta = [file.contentType, size].filter(Boolean).join(" · ");
						return (
							<li key={file.id} className="flex items-center justify-between gap-3 text-[12px]">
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
										{file.contentType.startsWith("image/") ? "Preview" : "Download"}
									</a>
								) : (
									<span className="shrink-0 text-zinc-400">Unavailable</span>
								)}
							</li>
						);
					})}
				</ul>
			)}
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
	const firstSubject = messages.find((message) => message.subject)?.subject ?? null;

	return (
		<div className="space-y-3">
			{hidden.length > 0 && (
				<button
					type="button"
					onClick={() => setExpanded(true)}
					className="w-full rounded-lg border border-dashed border-zinc-300 px-3 py-2 text-[13px] font-medium text-zinc-600 hover:bg-zinc-50">
					Show {hidden.length} earlier {hidden.length === 1 ? "message" : "messages"}
				</button>
			)}
			{visible.map((message) => (
				<MessageCard
					key={message.id}
					message={message}
					showSubject={Boolean(message.subject && message.subject !== firstSubject)}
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
