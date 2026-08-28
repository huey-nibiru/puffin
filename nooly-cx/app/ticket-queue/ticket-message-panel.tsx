"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { formatReceivedAt } from "./format";
import { SendIcon } from "./icons";
import { sendTicketReply } from "./send-ticket-reply";
import type { TicketThreadMessage } from "./queue-types";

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
	const router = useRouter();
	const name = customerName ?? customerEmail;
	const bottomRef = useRef<HTMLDivElement>(null);
	const [draft, setDraft] = useState(replyDraft ?? "");
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();

	useEffect(() => {
		setDraft(replyDraft ?? "");
		setError(null);
	}, [ticketId, replyDraft]);

	useEffect(() => {
		bottomRef.current?.scrollIntoView({ block: "end" });
	}, [messages.length, ticketId]);

	function handleSend() {
		const body = draft.trim();
		if (!body || isPending) return;

		setError(null);
		startTransition(async () => {
			const result = await sendTicketReply(ticketId, body);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setDraft("");
			router.refresh();
		});
	}

	function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (event.key === "Enter" && !event.shiftKey) {
			event.preventDefault();
			handleSend();
		}
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col bg-white">
			<div className="flex items-center gap-3 border-b border-zinc-200 px-6 py-3">
				<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-600">
					{initials(name)}
				</span>
				<div className="min-w-0">
					<p className="truncate text-sm font-semibold text-black">{name}</p>
					<p className="truncate text-[12px] text-zinc-400">{customerEmail}</p>
				</div>
			</div>

			<div className="flex-1 overflow-y-auto px-6 py-6">
				<div className="mx-auto flex max-w-2xl flex-col gap-4">
					{messages.length === 0 ? (
						<p className="py-12 text-center text-sm text-zinc-400">
							No messages on file.
						</p>
					) : (
						messages.map((message) => (
							<ChatBubble
								key={message.id}
								message={message}
								customerName={name}
							/>
						))
					)}
					<div ref={bottomRef} />
				</div>
			</div>

			<div className="border-t border-zinc-200 bg-white px-6 pb-8 pt-4">
				<div className="mx-auto max-w-2xl">
					{error && (
						<p className="mb-2 text-[13px] text-red-600">{error}</p>
					)}
					<div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-2 pb-3 focus-within:border-zinc-400">
						<textarea
							value={draft}
							onChange={(event) => setDraft(event.target.value)}
							onKeyDown={handleKeyDown}
							rows={8}
							placeholder="Write a reply…"
							className="w-full resize-none bg-transparent px-3 pb-6 pt-2 text-sm text-black outline-none placeholder:text-zinc-400"
						/>
						<div className="flex items-center justify-between gap-3 px-2 pt-2 pb-1">
							<p className="text-[11px] text-zinc-400">
								Enter to send · Shift+Enter for a new line
							</p>
							<button
								type="button"
								onClick={handleSend}
								disabled={isPending || !draft.trim()}
								className="flex items-center gap-1.5 rounded-lg bg-black px-3 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50">
								<SendIcon className="h-3.5 w-3.5" />
								{isPending ? "Sending…" : "Send email"}
							</button>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}

function ChatBubble({
	message,
	customerName,
}: {
	message: TicketThreadMessage;
	customerName: string;
}) {
	const isSupport = message.role === "support";

	return (
		<div className={`flex ${isSupport ? "justify-end" : "justify-start"}`}>
			<div className={`flex max-w-[80%] flex-col ${isSupport ? "items-end" : "items-start"}`}>
				<p
					className={`mb-1 text-[11px] ${isSupport ? "text-right text-zinc-400" : "text-zinc-400"}`}>
					{isSupport ? "Nooly" : customerName} · {formatReceivedAt(message.sentAt)}
				</p>
				{message.body ? (
					<div
						className={`whitespace-pre-wrap rounded-2xl px-4 py-3 text-[15px] leading-relaxed ${
							isSupport
								? "rounded-tr-md bg-black text-white"
								: "rounded-tl-md bg-zinc-100 text-zinc-800"
						}`}>
						{message.body}
					</div>
				) : null}
				{!isSupport && message.attachments && message.attachments.length > 0 && (
					<ul className="mt-2 flex flex-col gap-2">
						{message.attachments.map((file) => (
							<li key={file.id}>
								{file.contentType.startsWith("image/") && file.url ? (
									<a
										href={file.url}
										target="_blank"
										rel="noreferrer"
										className="block overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
										{/* eslint-disable-next-line @next/next/no-img-element */}
										<img
											src={file.url}
											alt={file.filename}
											className="max-h-56 w-full object-contain bg-zinc-50"
										/>
										<span className="block truncate px-3 py-1.5 text-[12px] text-zinc-500">
											{file.filename}
										</span>
									</a>
								) : file.url ? (
									<a
										href={file.url}
										target="_blank"
										rel="noreferrer"
										className="inline-flex max-w-full items-center rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[13px] text-zinc-700 hover:bg-zinc-100">
										<span className="truncate">{file.filename}</span>
									</a>
								) : (
									<span className="inline-flex max-w-full items-center rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[13px] text-zinc-500">
										<span className="truncate">{file.filename}</span>
									</span>
								)}
							</li>
						))}
					</ul>
				)}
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
