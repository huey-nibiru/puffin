"use client";

import {
	useEffect,
	useMemo,
	useRef,
	useState,
	useTransition,
	type KeyboardEvent,
	type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
	Bold,
	ChevronDown,
	FileText,
	Image as ImageIcon,
	Italic,
	Link,
	Mail,
	Paperclip,
	Smile,
	Underline,
	Video,
	X,
	Zap,
} from "lucide-react";
import { loadActiveMemos } from "@/app/memos/actions";
import { isSupportMailbox, type MailboxAddress } from "@/lib/mail/recipients";
import { MEMO_KIND_LABELS, type ActiveMemoOption } from "@/lib/memos/types";
import { addTicketRemark } from "../actions/add-ticket-remark";
import { draftReplyFromMemo } from "../actions/draft-reply-from-memo";
import { sendThreadReply, sendTicketReply } from "../actions/send-ticket-reply";
import { cn } from "../_shared/cn";
import { stayOnCurrentQueue } from "./ticket-status-menu";

type ComposerMode = "reply" | "remark";

type TicketReplyComposerProps = {
	ticketId?: string;
	/** When set, send on this Gmail thread even if triage has not made a ticket. */
	threadId?: string;
	subject?: string | null;
	/** Send & Close stays on assigned ticket edits. Thread replies can omit it. */
	canClose?: boolean;
	customerName: string | null;
	customerEmail: string;
	/** Reply-all Cc. The customer stays in To. */
	defaultCc?: MailboxAddress[];
	replyDraft: string | null;
	mode?: ComposerMode;
};

type ComposerFile = {
	id: string;
	file: File;
	previewUrl: string | null;
};

const CHANNELS = ["Email"] as const;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const SIGN_OFF = "Best,\nNooly Support";

const MACROS = [
	{
		name: "Order tracking",
		tags: ["wismo", "shipping"],
		body: "Hi {{name}},\n\nYour order is on the way. You can track it here, and it should arrive within the delivery window shown on the tracking page.\n\nLet me know if you need anything else.\n\nBest,\nNooly Support\n",
	},
	{
		name: "Refund issued",
		tags: ["refund"],
		body: "Hi {{name}},\n\nI've issued your refund. It should show back on the original payment method within 5–10 business days.\n\nThanks for your patience — we're here if you have any other questions.\n\nBest,\nNooly Support\n",
	},
	{
		name: "Damaged item",
		tags: ["damage", "replacement"],
		body: "Hi {{name}},\n\nI'm sorry your order arrived damaged. I've gone ahead and arranged a replacement for you at no extra cost.\n\nYou'll get a confirmation email shortly with the new shipping details.\n\nBest,\nNooly Support\n",
	},
	{
		name: "Cancel order",
		tags: ["cancel", "refund"],
		body: "Hi {{name}},\n\nI've cancelled your order and issued a refund to the original payment method. It should show back within 5–10 business days.\n\nThanks for your patience — we're here if you have any other questions.\n\nBest,\nNooly Support\n",
	},
	{
		name: "Escalate to Management",
		tags: ["escalate", "management"],
		body: "Hi {{name}},\n\nI've shared this with our management team, and they'll follow up with you shortly.\n\nBest,\nNooly Support\n",
	},
	{
		name: "Generic greeting",
		tags: ["greeting"],
		body: "Hi {{name}},\n\nThanks for reaching out to Nooly support — happy to help.\n\nBest,\nNooly Support\n",
	},
];

const SLASH_COMMANDS = [
	{
		trigger: "tracking",
		label: "Tracking update",
		description: "Share shipment status with the customer",
		body: "Your order is on the way. You can track it with the link in your shipping confirmation email.",
	},
	{
		trigger: "refund",
		label: "Refund confirmation",
		description: "Confirm a refund was issued",
		body: "I've issued your refund. It should appear on your original payment method within 5–10 business days.",
	},
	{
		trigger: "replace",
		label: "Replacement sent",
		description: "Confirm a replacement is on the way",
		body: "I've arranged a replacement for you at no extra cost. You'll receive a confirmation email with the new shipping details shortly.",
	},
	{
		trigger: "cancel",
		label: "Cancel order",
		description: "Confirm the order was cancelled and refunded",
		body: "I've cancelled your order and issued a refund to the original payment method. It should show back within 5–10 business days.",
	},
	{
		trigger: "escalate",
		label: "Escalate to Management",
		description: "Let the customer know management will follow up",
		body: "I've shared this with our management team, and they'll follow up with you shortly.",
	},
	{
		trigger: "greeting",
		label: "Greeting",
		description: "Warm opening line",
		body: "Hi there — thanks for reaching out to Nooly support. Happy to help.",
	},
];

const EMOJIS = ["👍", "🙏", "😊", "❤️", "✅", "🎉", "😅", "📦"];

const iconBtnClass =
	"inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800";

function AddressField({
	label,
	people,
	exclude,
	onChange,
}: {
	label: string;
	people: MailboxAddress[];
	exclude: string[];
	onChange: (next: MailboxAddress[]) => void;
}) {
	const [draft, setDraft] = useState("");
	const blocked = new Set(
		exclude.map((email) => email.trim().toLowerCase()).filter(Boolean),
	);

	function add(raw: string) {
		const email = raw.trim().replace(/,$/, "").toLowerCase();
		if (!email.includes("@") || email.includes(" ")) return false;
		if (isSupportMailbox(email) || blocked.has(email) || people.some((person) => person.email === email)) {
			setDraft("");
			return true;
		}
		onChange([...people, { email, name: null }]);
		setDraft("");
		return true;
	}

	return (
		<div className="flex min-w-0 flex-wrap items-center gap-1.5">
			<span className="w-8 shrink-0 text-[13px] text-zinc-400">{label}</span>
			{people.map((person) => (
				<span
					key={person.email}
					className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-zinc-100 px-2 py-0.5 text-[13px] text-zinc-700">
					<span className="truncate">
						{person.name ? `${person.name} (${person.email})` : person.email}
					</span>
					<button
						type="button"
						aria-label={`Remove ${label} ${person.email}`}
						onClick={() => onChange(people.filter((item) => item.email !== person.email))}
						className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700">
						<X className="h-3 w-3" strokeWidth={2} />
					</button>
				</span>
			))}
			<input
				value={draft}
				onChange={(event) => setDraft(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter" || event.key === "," || event.key === "Tab") {
						if (!draft.trim()) return;
						event.preventDefault();
						add(draft);
					}
				}}
				onBlur={() => {
					if (draft.trim()) add(draft);
				}}
				placeholder={people.length === 0 ? "Add email…" : ""}
				aria-label={label}
				className="min-w-[8rem] flex-1 bg-transparent text-[13px] text-zinc-700 outline-none placeholder:text-zinc-400"
			/>
		</div>
	);
}

export function TicketReplyComposer({
	ticketId,
	threadId,
	subject = null,
	canClose = true,
	customerName,
	customerEmail,
	defaultCc = [],
	replyDraft,
	mode = "reply",
}: TicketReplyComposerProps) {
	const router = useRouter();
	const editorRef = useRef<HTMLDivElement>(null);
	const savedRange = useRef<Range | null>(null);
	const imageInputRef = useRef<HTMLInputElement>(null);
	const videoInputRef = useRef<HTMLInputElement>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const filesRef = useRef<ComposerFile[]>([]);
	const replyBodyRef = useRef(replyDraft ?? "");
	const remarkBodyRef = useRef("");
	const [draft, setDraft] = useState(replyDraft ?? "");
	const [files, setFiles] = useState<ComposerFile[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();
	const [isDrafting, startDraft] = useTransition();
	const [channelOpen, setChannelOpen] = useState(false);
	const [channel, setChannel] = useState<(typeof CHANNELS)[number]>("Email");
	const [recipient, setRecipient] = useState<{ name: string; email: string } | null>(
		{
			name: customerName ?? customerEmail,
			email: customerEmail,
		},
	);
	const [recipientDraft, setRecipientDraft] = useState("");
	const [cc, setCc] = useState<MailboxAddress[]>(defaultCc);
	const [bcc, setBcc] = useState<MailboxAddress[]>([]);
	const defaultCcKey = defaultCc
		.map((person) => `${person.email}\t${person.name ?? ""}`)
		.join("\n");
	const [macroQuery, setMacroQuery] = useState("");
	const [macrosOpen, setMacrosOpen] = useState(false);
	const [activeMemos, setActiveMemos] = useState<ActiveMemoOption[]>([]);
	const [memosOpen, setMemosOpen] = useState(false);
	const [slashIndex, setSlashIndex] = useState(0);
	const [slashDismissed, setSlashDismissed] = useState(false);
	const [activePopover, setActivePopover] = useState<
		null | "emoji" | "link"
	>(null);
	const [linkUrl, setLinkUrl] = useState("https://");
	const [formats, setFormats] = useState({
		bold: false,
		italic: false,
		underline: false,
	});

	filesRef.current = files;

	useEffect(() => {
		replyBodyRef.current = replyDraft ?? "";
		remarkBodyRef.current = "";
		if (editorRef.current) {
			editorRef.current.innerText = replyDraft ?? "";
		}
		setDraft(replyDraft ?? "");
		setError(null);
		setRecipient({
			name: customerName ?? customerEmail,
			email: customerEmail,
		});
		setRecipientDraft("");
		setMacroQuery("");
		setMacrosOpen(false);
		setMemosOpen(false);
		setActivePopover(null);
		setSlashDismissed(false);
		setFiles((current) => {
			for (const item of current) {
				if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
			}
			return [];
		});
	}, [ticketId, threadId, replyDraft, customerName, customerEmail]);

	const audienceKey = `${ticketId ?? ""}\n${threadId ?? ""}\n${customerEmail}\n${defaultCcKey}`;
	const [audienceScope, setAudienceScope] = useState(audienceKey);
	if (audienceScope !== audienceKey) {
		setAudienceScope(audienceKey);
		setRecipient({
			name: customerName ?? customerEmail,
			email: customerEmail,
		});
		setCc(defaultCc);
		setBcc([]);
		setRecipientDraft("");
	}

	useEffect(() => {
		const next = mode === "remark" ? remarkBodyRef.current : replyBodyRef.current;
		if (editorRef.current) {
			editorRef.current.innerText = next;
		}
		setDraft(next);
		setError(null);
		setMacrosOpen(false);
		setMemosOpen(false);
		setActivePopover(null);
		setSlashDismissed(false);
	}, [mode]);

	useEffect(() => {
		if (mode === "remark") return;
		let cancelled = false;
		loadActiveMemos()
			.then((memos) => {
				if (!cancelled) setActiveMemos(memos);
			})
			.catch(() => {
				if (!cancelled) setActiveMemos([]);
			});
		return () => {
			cancelled = true;
		};
	}, [mode, ticketId]);

	useEffect(() => {
		return () => {
			for (const item of filesRef.current) {
				if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
			}
		};
	}, []);

	const firstName = (customerName ?? customerEmail).split(/[\s@]/)[0] || "there";

	const slashQuery = useMemo(() => {
		const match = /(?:^|\n)\/([^\s]*)$/.exec(draft.replace(/\u00a0/g, " "));
		return match ? match[1] : null;
	}, [draft]);

	const slashMatches = useMemo(() => {
		if (slashQuery === null || slashDismissed) return [];
		const q = slashQuery.toLowerCase();
		return SLASH_COMMANDS.filter(
			(command) =>
				command.trigger.startsWith(q) ||
				command.label.toLowerCase().includes(q),
		);
	}, [slashQuery, slashDismissed]);

	const slashOpen = slashMatches.length > 0;

	const filteredMacros = useMemo(() => {
		const q = macroQuery.trim().toLowerCase();
		if (!q) return MACROS;
		return MACROS.filter(
			(macro) =>
				macro.name.toLowerCase().includes(q) ||
				macro.tags.some((tag) => tag.includes(q)) ||
				macro.body.toLowerCase().includes(q),
		);
	}, [macroQuery]);

	useEffect(() => {
		setSlashIndex(0);
	}, [slashQuery]);

	useEffect(() => {
		function onSelectionChange() {
			if (!editorRef.current) return;
			const selection = window.getSelection();
			if (!selection || selection.rangeCount === 0) return;
			if (!editorRef.current.contains(selection.anchorNode)) return;
			savedRange.current = selection.getRangeAt(0).cloneRange();
			setFormats({
				bold: document.queryCommandState("bold"),
				italic: document.queryCommandState("italic"),
				underline: document.queryCommandState("underline"),
			});
		}
		document.addEventListener("selectionchange", onSelectionChange);
		return () => document.removeEventListener("selectionchange", onSelectionChange);
	}, []);

	function syncFromEditor() {
		const text = editorRef.current?.innerText.replace(/\u00a0/g, " ") ?? "";
		if (mode === "remark") {
			remarkBodyRef.current = text;
		} else {
			replyBodyRef.current = text;
		}
		setDraft(text);
		if (text.endsWith("/")) setSlashDismissed(false);
	}

	function restoreSelection() {
		const editor = editorRef.current;
		if (!editor) return;
		editor.focus();
		const selection = window.getSelection();
		if (!selection) return;
		selection.removeAllRanges();
		if (savedRange.current) {
			selection.addRange(savedRange.current);
			return;
		}
		placeCaretAtEnd(editor);
	}

	function execFormat(command: string, value?: string) {
		restoreSelection();
		document.execCommand(command, false, value);
		syncFromEditor();
		setFormats({
			bold: document.queryCommandState("bold"),
			italic: document.queryCommandState("italic"),
			underline: document.queryCommandState("underline"),
		});
	}

	function insertPlainText(text: string) {
		restoreSelection();
		const html = escapeHtml(text).replace(/\n/g, "<br>");
		document.execCommand("insertHTML", false, html);
		syncFromEditor();
	}

	function applyTemplate(body: string) {
		const editor = editorRef.current;
		const next = withSignOff(body.replaceAll("{{name}}", firstName));
		if (editor) {
			editor.innerHTML = escapeHtml(next).replace(/\n/g, "<br>");
			editor.focus();
			placeCaretAtEnd(editor);
			const selection = window.getSelection();
			savedRange.current =
				selection && selection.rangeCount > 0
					? selection.getRangeAt(0).cloneRange()
					: null;
		}
		setMacrosOpen(false);
		setMacroQuery("");
		setSlashDismissed(true);
		syncFromEditor();
	}

	function replaceDraft(body: string) {
		const editor = editorRef.current;
		if (editor) {
			editor.innerText = body;
			editor.focus();
			placeCaretAtEnd(editor);
			const selection = window.getSelection();
			savedRange.current =
				selection && selection.rangeCount > 0
					? selection.getRangeAt(0).cloneRange()
					: null;
		}
		replyBodyRef.current = body;
		setDraft(body);
		setMemosOpen(false);
		setMacrosOpen(false);
		setSlashDismissed(true);
	}

	function chooseMemo(memoId: string) {
		setMemosOpen(false);
		setError(null);
		startDraft(async () => {
			const result = await draftReplyFromMemo({
				memoId,
				ticketId,
				threadId,
			});
			if (!result.ok) {
				setError(result.error);
				return;
			}
			replaceDraft(result.body);
		});
	}

	function applySlashCommand(body: string) {
		const editor = editorRef.current;
		if (!editor) return;
		const text = (editor.innerText ?? "").replace(/\u00a0/g, " ");
		const next = text.replace(/(^|\n)\/[^\s]*$/, `$1${body}`);
		editor.innerHTML = escapeHtml(next).replace(/\n/g, "<br>");
		placeCaretAtEnd(editor);
		setSlashDismissed(true);
		syncFromEditor();
	}

	function applyLink() {
		const raw = linkUrl.trim();
		if (!raw) return;
		const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
		restoreSelection();
		const selection = window.getSelection();
		if (!selection || selection.isCollapsed) {
			document.execCommand(
				"insertHTML",
				false,
				`<a href="${escapeHtml(href)}" target="_blank" rel="noreferrer">${escapeHtml(href)}</a>`,
			);
		} else {
			document.execCommand("createLink", false, href);
		}
		setActivePopover(null);
		setLinkUrl("https://");
		syncFromEditor();
	}

	function addFiles(list: FileList | null, kind: "image" | "video" | "file") {
		if (!list?.length) return;
		const incoming: ComposerFile[] = [];
		for (const file of Array.from(list)) {
			if (kind === "image" && !file.type.startsWith("image/")) continue;
			if (kind === "video" && !file.type.startsWith("video/")) continue;
			if (file.size > MAX_FILE_BYTES) {
				setError(`${file.name} is larger than 15MB.`);
				continue;
			}
			incoming.push({
				id: crypto.randomUUID(),
				file,
				previewUrl:
					file.type.startsWith("image/") || file.type.startsWith("video/")
						? URL.createObjectURL(file)
						: null,
			});
		}
		if (incoming.length === 0) return;
		setError(null);
		setFiles((current) => [...current, ...incoming]);
	}

	function removeFile(id: string) {
		setFiles((current) => {
			const next = current.filter((item) => item.id !== id);
			const removed = current.find((item) => item.id === id);
			if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
			return next;
		});
	}

	function clearEditor() {
		if (editorRef.current) editorRef.current.innerHTML = "";
		setDraft("");
		if (mode === "remark") {
			remarkBodyRef.current = "";
		} else {
			replyBodyRef.current = "";
		}
		setFiles((current) => {
			for (const item of current) {
				if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
			}
			return [];
		});
	}

	function handleSend(closeAfter: boolean) {
		const body = draft.trim();
		if ((!body && files.length === 0) || isPending || !recipient) return;

		const form = new FormData();
		if (ticketId) form.set("ticketId", ticketId);
		if (threadId) form.set("threadId", threadId);
		form.set("toEmail", recipient.email);
		form.set("toName", recipient.name);
		form.set("cc", JSON.stringify(cc));
		form.set("bcc", JSON.stringify(bcc));
		form.set("bodyText", body);
		form.set("bodyHtml", editorRef.current?.innerHTML ?? "");
		form.set("close", closeAfter ? "1" : "0");
		for (const item of files) {
			form.append("attachments", item.file);
		}

		setError(null);
		startTransition(async () => {
			const result = threadId
				? await sendThreadReply(form)
				: await sendTicketReply(form);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			clearEditor();
			if (closeAfter) {
				stayOnCurrentQueue(router);
				return;
			}
			router.refresh();
		});
	}

	function handleAddRemark() {
		const body = draft.trim();
		if (!body || isPending || !ticketId) return;

		setError(null);
		startTransition(async () => {
			const result = await addTicketRemark(ticketId, body);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			clearEditor();
			router.refresh();
		});
	}

	function handleComposerKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		if (isRemark) return;
		if (slashOpen) {
			if (event.key === "ArrowDown") {
				event.preventDefault();
				setSlashIndex((current) => (current + 1) % slashMatches.length);
				return;
			}
			if (event.key === "ArrowUp") {
				event.preventDefault();
				setSlashIndex(
					(current) => (current - 1 + slashMatches.length) % slashMatches.length,
				);
				return;
			}
			if (event.key === "Enter" || event.key === "Tab") {
				event.preventDefault();
				const command = slashMatches[slashIndex] ?? slashMatches[0];
				if (command) applySlashCommand(command.body);
				return;
			}
			if (event.key === "Escape") {
				event.preventDefault();
				setSlashDismissed(true);
				return;
			}
		}

		if (event.key === "/") {
			setSlashDismissed(false);
		}
	}

	function addRecipient() {
		const value = recipientDraft.trim();
		if (!value.includes("@")) return;
		setRecipient({ name: value, email: value });
		setRecipientDraft("");
	}

	const canSend =
		mode === "remark"
			? draft.trim().length > 0
			: Boolean(recipient) && (draft.trim().length > 0 || files.length > 0);
	const isRemark = mode === "remark";

	return (
		<div className="flex h-full min-h-0 flex-col bg-surface px-4 pb-3 pt-2">
			{error && <p className="mb-2 px-0.5 text-[13px] text-red-600">{error}</p>}

			<div className="flex min-h-0 flex-1 flex-col rounded-xl border border-zinc-200 bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
				<div className="flex shrink-0 flex-wrap items-start gap-2 rounded-t-xl border-b border-zinc-200 px-3.5 py-2">
					{isRemark ? (
						<p className="text-[13px] text-zinc-500">
							Internal remark · not sent to the customer
						</p>
					) : (
						<>
							<div className="relative">
								<button
									type="button"
									onClick={() => {
										setChannelOpen((open) => !open);
										setActivePopover(null);
									}}
									className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-1 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800"
									aria-label="Select channel">
									<Mail className="h-4 w-4" strokeWidth={1.75} />
									<ChevronDown className="h-3 w-3" strokeWidth={2} />
								</button>
								{channelOpen && (
									<>
										<button
											type="button"
											aria-label="Close channel menu"
											onClick={() => setChannelOpen(false)}
											className="fixed inset-0 z-10 cursor-default"
										/>
										<div className="absolute left-0 top-full z-20 mt-1 min-w-[140px] rounded-lg border border-zinc-200 bg-surface py-1 shadow-lg">
											{CHANNELS.map((option) => (
												<button
													key={option}
													type="button"
													onClick={() => {
														setChannel(option);
														setChannelOpen(false);
													}}
													className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-[13px] text-zinc-700 hover:bg-zinc-50">
													<Mail className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.75} />
													{option}
													{channel === option && (
														<span className="ml-auto text-[11px] text-zinc-400">Selected</span>
													)}
												</button>
											))}
										</div>
									</>
								)}
							</div>

							<div className="flex min-w-0 flex-1 flex-col gap-1.5">
								<div className="flex min-w-0 flex-wrap items-center gap-1.5">
									<span className="w-8 shrink-0 text-[13px] text-zinc-400">To</span>
									{recipient ? (
										<span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-zinc-100 px-2 py-0.5 text-[13px] text-zinc-700">
											<span className="truncate">
												{recipient.name === recipient.email
													? recipient.email
													: `${recipient.name} (${recipient.email})`}
											</span>
											<button
												type="button"
												aria-label="Remove recipient"
												onClick={() => setRecipient(null)}
												className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700">
												<X className="h-3 w-3" strokeWidth={2} />
											</button>
										</span>
									) : (
										<input
											value={recipientDraft}
											onChange={(event) => setRecipientDraft(event.target.value)}
											onKeyDown={(event) => {
												if (event.key === "Enter") {
													event.preventDefault();
													addRecipient();
												}
											}}
											onBlur={addRecipient}
											placeholder="Add email…"
											className="min-w-0 flex-1 bg-transparent text-[13px] text-zinc-700 outline-none placeholder:text-zinc-400"
										/>
									)}
								</div>
								<AddressField
									label="Cc"
									people={cc}
									exclude={[recipient?.email ?? "", ...bcc.map((person) => person.email)]}
									onChange={setCc}
								/>
								<AddressField
									label="Bcc"
									people={bcc}
									exclude={[recipient?.email ?? "", ...cc.map((person) => person.email)]}
									onChange={setBcc}
								/>
							</div>
						</>
					)}
				</div>

				{!isRemark && subject && (
					<p className="truncate border-b border-zinc-100 px-3.5 py-1.5 text-[12px] text-zinc-500">
						Subject: {/^re:/i.test(subject) ? subject : `Re: ${subject}`}
					</p>
				)}

				{!isRemark && (
				<div className="relative shrink-0 border-b border-zinc-200">
					<div className="flex items-center gap-2 px-3.5 py-2">
						<Zap className="h-4 w-4 shrink-0 text-zinc-400" strokeWidth={1.75} />
						<input
							value={macroQuery}
							onChange={(event) => {
								setMacroQuery(event.target.value);
								setMacrosOpen(true);
							}}
							onFocus={() => {
								setMemosOpen(false);
								setMacrosOpen(true);
							}}
							onBlur={() => {
								window.setTimeout(() => setMacrosOpen(false), 150);
							}}
							placeholder="Search macros by name, tags or body..."
							className="min-w-0 flex-1 bg-transparent text-[13px] text-zinc-700 outline-none placeholder:text-zinc-400"
						/>
						<div className="relative shrink-0">
							<button
								type="button"
								disabled={isDrafting}
								aria-expanded={memosOpen}
								aria-haspopup="listbox"
								onClick={() => {
									setMacrosOpen(false);
									setMemosOpen((open) => !open);
								}}
								className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[13px] font-medium text-zinc-600 hover:bg-zinc-100 disabled:cursor-default disabled:opacity-60">
								{isDrafting ? "Writing draft…" : "Memos"}
								<ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
							</button>
							{memosOpen && (
								<div className="absolute right-0 bottom-full z-30 mb-1 max-h-56 w-72 overflow-y-auto rounded-lg border border-zinc-200 bg-surface shadow-lg">
									{activeMemos.length === 0 ? (
										<p className="px-3 py-3 text-[13px] text-zinc-400">
											No active memos
										</p>
									) : (
										activeMemos.map((memo) => (
											<button
												key={memo.id}
												type="button"
												onMouseDown={(event) => event.preventDefault()}
												onClick={() => chooseMemo(memo.id)}
												className="flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2.5 text-left hover:bg-zinc-50">
												<span className="text-[13px] font-medium text-zinc-800">
													{memo.title}
												</span>
												<span className="text-[12px] text-zinc-400">
													{MEMO_KIND_LABELS[memo.kind]}
												</span>
											</button>
										))
									)}
								</div>
							)}
						</div>
					</div>
					{macrosOpen && (
						<div className="absolute inset-x-0 top-full z-20 max-h-56 overflow-y-auto border-b border-zinc-200 bg-surface shadow-lg">
							{filteredMacros.length === 0 ? (
								<p className="px-3.5 py-3 text-[13px] text-zinc-400">No macros match that search.</p>
							) : (
								filteredMacros.map((macro) => (
									<button
										key={macro.name}
										type="button"
										onMouseDown={(event) => event.preventDefault()}
										onClick={() => applyTemplate(macro.body)}
										className="flex w-full cursor-pointer flex-col gap-0.5 px-3.5 py-2.5 text-left hover:bg-zinc-50">
										<span className="text-[13px] font-medium text-zinc-800">{macro.name}</span>
										<span className="truncate text-[12px] text-zinc-400">
											{macro.tags.join(" · ")} · {macro.body.replace(/\s+/g, " ").trim()}
										</span>
									</button>
								))
							)}
						</div>
					)}
				</div>
				)}

				<div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-3.5 py-3">
					{!isRemark && slashOpen && (
						<div className="absolute inset-x-3 bottom-full z-20 mb-1 overflow-hidden rounded-lg border border-zinc-200 bg-surface shadow-lg">
							<p className="border-b border-zinc-100 px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Commands
							</p>
							{slashMatches.map((command, index) => (
								<button
									key={command.trigger}
									type="button"
									onMouseDown={(event) => event.preventDefault()}
									onClick={() => applySlashCommand(command.body)}
									className={`flex w-full cursor-pointer items-start gap-3 px-3 py-2 text-left ${
										index === slashIndex ? "bg-zinc-100" : "hover:bg-zinc-50"
									}`}>
									<span className="mt-0.5 font-mono text-[12px] text-zinc-500">
										/{command.trigger}
									</span>
									<span className="min-w-0">
										<span className="block text-[13px] font-medium text-zinc-800">
											{command.label}
										</span>
										<span className="block text-[12px] text-zinc-400">
											{command.description}
										</span>
									</span>
								</button>
							))}
						</div>
					)}
					{!draft.trim() && (
						<p className="pointer-events-none absolute left-3.5 top-3 text-[14px] leading-6 text-zinc-400">
							{isRemark ? "Add a remark for the team…" : "Type '/' for commands"}
						</p>
					)}
					<div
						ref={editorRef}
						contentEditable
						role="textbox"
						aria-multiline="true"
						aria-label={isRemark ? "Remark" : "Reply"}
						suppressContentEditableWarning
						onInput={syncFromEditor}
						onKeyDown={handleComposerKeyDown}
						className="min-h-[80px] w-full flex-1 bg-transparent text-[14px] leading-6 text-zinc-800 outline-none [&_a]:text-blue-600 [&_a]:underline [&_b]:font-bold [&_em]:italic [&_i]:italic [&_strong]:font-bold [&_u]:underline"
					/>
					{!isRemark && files.length > 0 && (
						<ul className="mt-3 flex flex-wrap gap-2">
							{files.map((item) => (
								<li key={item.id}>
									<ComposerFileChip item={item} onRemove={() => removeFile(item.id)} />
								</li>
							))}
						</ul>
					)}
					<input
						ref={imageInputRef}
						type="file"
						accept="image/*"
						multiple
						className="hidden"
						onChange={(event) => {
							addFiles(event.target.files, "image");
							event.target.value = "";
						}}
					/>
					<input
						ref={videoInputRef}
						type="file"
						accept="video/*"
						multiple
						className="hidden"
						onChange={(event) => {
							addFiles(event.target.files, "video");
							event.target.value = "";
						}}
					/>
					<input
						ref={fileInputRef}
						type="file"
						multiple
						className="hidden"
						onChange={(event) => {
							addFiles(event.target.files, "file");
							event.target.value = "";
						}}
					/>
				</div>

				<div className="flex shrink-0 flex-wrap items-center gap-0.5 border-t border-zinc-200 px-2 py-1.5">
					<button
						type="button"
						title="Bold"
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => execFormat("bold")}
						className={`${iconBtnClass} ${formats.bold ? "bg-zinc-100 text-foreground" : ""}`}>
						<Bold className="h-4 w-4" strokeWidth={1.75} />
					</button>
					<button
						type="button"
						title="Italic"
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => execFormat("italic")}
						className={`${iconBtnClass} ${formats.italic ? "bg-zinc-100 text-foreground" : ""}`}>
						<Italic className="h-4 w-4" strokeWidth={1.75} />
					</button>
					<button
						type="button"
						title="Underline"
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => execFormat("underline")}
						className={`${iconBtnClass} ${formats.underline ? "bg-zinc-100 text-foreground" : ""}`}>
						<Underline className="h-4 w-4" strokeWidth={1.75} />
					</button>
					<div className="relative">
						<button
							type="button"
							title="Insert link"
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => {
								setActivePopover((current) => (current === "link" ? null : "link"));
								setLinkUrl("https://");
							}}
							className={iconBtnClass}>
							<Link className="h-4 w-4" strokeWidth={1.75} />
						</button>
						{activePopover === "link" && (
							<ToolbarMenu onClose={() => setActivePopover(null)}>
								<div className="flex items-center gap-2 px-2 py-2">
									<input
										value={linkUrl}
										onChange={(event) => setLinkUrl(event.target.value)}
										onKeyDown={(event) => {
											if (event.key === "Enter") {
												event.preventDefault();
												applyLink();
											}
										}}
										placeholder="https://"
										className="w-44 rounded-md border border-zinc-200 px-2 py-1 text-[13px] text-zinc-800 outline-none focus:border-zinc-400"
									/>
									<button
										type="button"
										onClick={applyLink}
										className="cursor-pointer rounded-md bg-zinc-900 px-2 py-1 text-[12px] font-medium text-white hover:bg-zinc-800">
										Add
									</button>
								</div>
							</ToolbarMenu>
						)}
					</div>
					{!isRemark && (
						<>
							<button
								type="button"
								title="Insert image"
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => imageInputRef.current?.click()}
								className={iconBtnClass}>
								<ImageIcon className="h-4 w-4" strokeWidth={1.75} />
							</button>
							<button
								type="button"
								title="Insert video"
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => videoInputRef.current?.click()}
								className={iconBtnClass}>
								<Video className="h-4 w-4" strokeWidth={1.75} />
							</button>
							<button
								type="button"
								title="Attach file"
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => fileInputRef.current?.click()}
								className={iconBtnClass}>
								<Paperclip className="h-4 w-4" strokeWidth={1.75} />
							</button>
						</>
					)}
					<div className="relative">
						<button
							type="button"
							title="Emoji"
							onMouseDown={(event) => event.preventDefault()}
							onClick={() =>
								setActivePopover((current) => (current === "emoji" ? null : "emoji"))
							}
							className={iconBtnClass}>
							<Smile className="h-4 w-4" strokeWidth={1.75} />
						</button>
						{activePopover === "emoji" && (
							<ToolbarMenu
								className="min-w-max"
								onClose={() => setActivePopover(null)}>
								<div className="grid grid-cols-8 gap-2 p-2.5">
									{EMOJIS.map((emoji) => (
										<button
											key={emoji}
											type="button"
											onMouseDown={(event) => event.preventDefault()}
											onClick={() => {
												insertPlainText(emoji);
												setActivePopover(null);
											}}
											className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-base hover:bg-zinc-100">
											{emoji}
										</button>
									))}
								</div>
							</ToolbarMenu>
						)}
					</div>
				</div>

				<div className="flex shrink-0 items-center gap-2 rounded-b-xl border-t border-zinc-200 px-3 py-2.5">
					{isRemark ? (
						<button
							type="button"
							onClick={handleAddRemark}
							disabled={isPending || !canSend}
							className="cursor-pointer rounded-md bg-zinc-900 px-3.5 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40">
							{isPending ? "Adding…" : "Add remark"}
						</button>
					) : (
						<>
							<button
								type="button"
								onClick={() => handleSend(false)}
								disabled={isPending || !canSend}
								className="cursor-pointer rounded-md bg-zinc-900 px-3.5 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40">
								{isPending ? "Sending…" : "Send"}
							</button>
							{ticketId && canClose && (
								<button
									type="button"
									onClick={() => handleSend(true)}
									disabled={isPending || !canSend}
									className="cursor-pointer rounded-md border border-zinc-200 bg-surface px-3.5 py-1.5 text-[13px] font-medium text-zinc-800 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40">
									Send & Close
								</button>
							)}
						</>
					)}
				</div>
			</div>
		</div>
	);
}

function ComposerFileChip({
	item,
	onRemove,
}: {
	item: ComposerFile;
	onRemove: () => void;
}) {
	const type = item.file.type;

	if (type.startsWith("image/") && item.previewUrl) {
		return (
			<div className="relative h-24 w-24 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
				{/* eslint-disable-next-line @next/next/no-img-element */}
				<img
					src={item.previewUrl}
					alt={item.file.name}
					className="h-full w-full object-cover"
				/>
				<RemoveFileButton onRemove={onRemove} />
			</div>
		);
	}

	if (type.startsWith("video/") && item.previewUrl) {
		return (
			<div className="relative h-24 w-40 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
				<video src={item.previewUrl} className="h-full w-full object-cover" muted />
				<RemoveFileButton onRemove={onRemove} />
			</div>
		);
	}

	return (
		<div className="relative flex max-w-[220px] items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2">
			<FileText className="h-4 w-4 shrink-0 text-zinc-400" strokeWidth={1.75} />
			<div className="min-w-0 pr-4">
				<p className="truncate text-[12px] font-medium text-zinc-700">{item.file.name}</p>
				<p className="text-[11px] text-zinc-400">{formatFileSize(item.file.size)}</p>
			</div>
			<RemoveFileButton onRemove={onRemove} />
		</div>
	);
}

function RemoveFileButton({ onRemove }: { onRemove: () => void }) {
	return (
		<button
			type="button"
			aria-label="Remove file"
			onClick={onRemove}
			className="absolute right-1 top-1 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white hover:bg-black">
			<X className="h-3 w-3" strokeWidth={2} />
		</button>
	);
}

function ToolbarMenu({
	children,
	onClose,
	className,
}: {
	children: ReactNode;
	onClose: () => void;
	className?: string;
}) {
	return (
		<>
			<button
				type="button"
				aria-label="Close menu"
				onClick={onClose}
				className="fixed inset-0 z-10 cursor-default"
			/>
			<div
				className={cn(
					"absolute bottom-full left-0 z-20 mb-1 overflow-hidden rounded-lg border border-zinc-200 bg-surface py-1 shadow-lg",
					className ?? "min-w-[180px]",
				)}>
				{children}
			</div>
		</>
	);
}

function withSignOff(body: string): string {
	const trimmed = body.replace(/\s+$/g, "");
	if (/(?:^|\n)Best,\nNooly Support$/i.test(trimmed)) {
		return `${trimmed}\n`;
	}
	return `${trimmed}\n\n${SIGN_OFF}\n`;
}

function escapeHtml(value: string) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
}

function placeCaretAtEnd(el: HTMLElement) {
	const range = document.createRange();
	range.selectNodeContents(el);
	range.collapse(false);
	const selection = window.getSelection();
	selection?.removeAllRanges();
	selection?.addRange(range);
}

function formatFileSize(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
