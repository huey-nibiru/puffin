"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
	Bold,
	Code,
	Italic,
	Link,
	List,
	ListOrdered,
	Redo2,
	Smile,
	Undo2,
} from "lucide-react";

const CHIP =
	'<span data-variable="contact.first_name" contenteditable="false" class="mx-0.5 inline-flex items-center gap-1 rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-800">{{contact.first_name}}<button type="button" data-remove-variable tabindex="-1" class="text-zinc-400">×</button></span>';

const EMOJIS = ["😀", "👍", "⭐", "🙏", "💛"];

function toEditor(value: string) {
	return value.replaceAll("{{contact.first_name}}", CHIP);
}

function fromEditor(html: string) {
	return html.replace(
		/<span[^>]*data-variable="contact\.first_name"[^>]*>[\s\S]*?<\/span>/g,
		"{{contact.first_name}}",
	);
}

export function RichText({
	value,
	onChange,
	disabled,
}: {
	value: string;
	onChange: (value: string) => void;
	disabled?: boolean;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const [menu, setMenu] = useState<"variables" | "emoji" | null>(null);
	const [edited, setEdited] = useState(false);

	useEffect(() => {
		const node = ref.current;
		if (!node || document.activeElement === node) return;
		const next = toEditor(value);
		if (node.innerHTML !== next) node.innerHTML = next;
	}, [value]);

	function emit() {
		const html = fromEditor(ref.current?.innerHTML ?? "");
		setEdited(true);
		onChange(html);
	}

	function command(name: string, arg?: string) {
		ref.current?.focus();
		document.execCommand(name, false, arg);
		emit();
	}

	function insertVariable() {
		ref.current?.focus();
		document.execCommand("insertHTML", false, CHIP);
		setMenu(null);
		emit();
	}

	return (
		<div className={`overflow-hidden rounded-md border border-zinc-200 bg-surface ${disabled ? "opacity-50" : ""}`}>
			<div className="flex flex-wrap items-center gap-0.5 border-b border-zinc-100 px-1 py-1">
				<div className="relative">
					<button type="button" disabled={disabled} className="rounded px-1.5 py-1 text-[11px] hover:bg-zinc-100 disabled:opacity-40" onClick={() => setMenu(menu === "variables" ? null : "variables")}>
						Variables (−)
					</button>
					{menu === "variables" ? (
						<button type="button" className="absolute left-0 top-full z-10 mt-1 whitespace-nowrap rounded-md border border-zinc-200 bg-surface px-2 py-1 text-left text-[11px] shadow" onClick={insertVariable}>
							contact.first_name
						</button>
					) : null}
				</div>
				<Tool label="Bold" disabled={disabled} onClick={() => command("bold")}><Bold className="h-3.5 w-3.5" /></Tool>
				<Tool label="Italic" disabled={disabled} onClick={() => command("italic")}><Italic className="h-3.5 w-3.5" /></Tool>
				<Tool label="Bulleted list" disabled={disabled} onClick={() => command("insertUnorderedList")}><List className="h-3.5 w-3.5" /></Tool>
				<Tool label="Numbered list" disabled={disabled} onClick={() => command("insertOrderedList")}><ListOrdered className="h-3.5 w-3.5" /></Tool>
				<Tool
					label="Link"
					disabled={disabled}
					onClick={() => {
						const href = window.prompt("Link URL");
						if (href) command("createLink", href);
					}}>
					<Link className="h-3.5 w-3.5" />
				</Tool>
				<Tool label="Undo" disabled={disabled || !edited} onClick={() => command("undo")}><Undo2 className="h-3.5 w-3.5" /></Tool>
				<Tool label="Redo" disabled={disabled || !edited} onClick={() => command("redo")}><Redo2 className="h-3.5 w-3.5" /></Tool>
				<Tool label="Code" disabled onClick={() => command("formatBlock", "pre")}><Code className="h-3.5 w-3.5" /></Tool>
				<div className="relative">
					<Tool label="Emoji" disabled={disabled} onClick={() => setMenu(menu === "emoji" ? null : "emoji")}><Smile className="h-3.5 w-3.5" /></Tool>
					{menu === "emoji" ? (
						<div className="absolute right-0 top-full z-10 mt-1 flex gap-1 rounded-md border border-zinc-200 bg-surface p-1 shadow">
							{EMOJIS.map((emoji) => (
								<button key={emoji} type="button" className="px-1" onClick={() => { command("insertText", emoji); setMenu(null); }}>
									{emoji}
								</button>
							))}
						</div>
					) : null}
				</div>
			</div>
			<div
				ref={ref}
				role="textbox"
				aria-multiline="true"
				aria-label="CSAT message"
				contentEditable={!disabled}
				suppressContentEditableWarning
				className="min-h-28 px-3 py-2 text-[13px] leading-6 outline-none [&_p]:my-1"
				onInput={emit}
				onClick={(event) => {
					const remove = (event.target as HTMLElement).closest("[data-remove-variable]");
					if (!remove) return;
					remove.closest("[data-variable]")?.remove();
					emit();
				}}
			/>
		</div>
	);
}

function Tool({
	label,
	disabled,
	onClick,
	children,
}: {
	label: string;
	disabled?: boolean;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="rounded p-1 text-zinc-700 hover:bg-zinc-100 disabled:opacity-40">
			{children}
		</button>
	);
}

export function messagePreviewHtml(value: string) {
	return toEditor(value);
}
