import { stripQuotedHtml } from "@/lib/gmail/strip-quoted";
import {
	getLatestMessage,
	getQuotedPreviousMessage,
} from "@/app/ticket-queue/_shared/format";

const BLOCKED_TAGS =
	"script|style|iframe|object|embed|form|svg|math|link|meta|base|noscript|template|frame|frameset|applet";

const ALLOWED_TAGS = new Set([
	"a",
	"abbr",
	"b",
	"blockquote",
	"br",
	"caption",
	"center",
	"code",
	"col",
	"colgroup",
	"dd",
	"div",
	"dl",
	"dt",
	"em",
	"font",
	"h1",
	"h2",
	"h3",
	"h4",
	"h5",
	"h6",
	"hr",
	"i",
	"img",
	"li",
	"ol",
	"p",
	"pre",
	"span",
	"strong",
	"sub",
	"sup",
	"table",
	"tbody",
	"td",
	"tfoot",
	"th",
	"thead",
	"tr",
	"u",
	"ul",
	"wbr",
]);

const VOID_TAGS = new Set(["br", "hr", "img", "wbr", "col"]);

const GLOBAL_ATTRS = new Set([
	"title",
	"style",
	"align",
	"valign",
	"width",
	"height",
	"bgcolor",
	"dir",
]);

const TAG_ATTRS: Record<string, Set<string>> = {
	a: new Set(["href"]),
	img: new Set(["src", "alt"]),
	td: new Set(["colspan", "rowspan"]),
	th: new Set(["colspan", "rowspan"]),
	table: new Set(["border", "cellpadding", "cellspacing"]),
	font: new Set(["color", "face", "size"]),
	col: new Set(["span"]),
	colgroup: new Set(["span"]),
};

export type SanitizedHtml = {
	html: string;
	hasRemoteImages: boolean;
};

function escapeAttr(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

function decodeUrl(value: string): string {
	return value
		.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
			const code = Number.parseInt(hex, 16);
			return Number.isFinite(code) ? String.fromCodePoint(code) : "";
		})
		.replace(/&#(\d+);/g, (_, num: string) => {
			const code = Number.parseInt(num, 10);
			return Number.isFinite(code) ? String.fromCodePoint(code) : "";
		})
		.replace(/&(colon|tab|newline);/gi, "")
		.replace(/[\u0000-\u0020]+/g, "");
}

function safeHref(value: string): string | null {
	const normalized = decodeUrl(value).trim();
	if (/^(https?:|mailto:|tel:)/i.test(normalized)) return normalized;
	return null;
}

function imageKind(value: string): "remote" | "embedded" | null {
	const normalized = decodeUrl(value).trim();
	if (/^https?:\/\//i.test(normalized) || normalized.startsWith("//")) {
		return "remote";
	}
	if (/^data:image\/(png|gif|jpe?g|webp);base64,/i.test(normalized)) {
		return "embedded";
	}
	return null;
}

function safeStyle(value: string): string | null {
	if (value.length > 500) return null;
	if (/url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:|-moz-binding/i.test(value)) {
		return null;
	}
	return value;
}

function stripBlocked(html: string): string {
	let current = html.replace(/<!--[\s\S]*?-->/g, "");
	// Require the same tag on open/close. A loose "(style|meta)…/(style|meta)"
	// pattern matches <meta>…</style> and deletes the whole message body in
	// Outlook HTML that carries a trailing empty <style></style>.
	const paired = new RegExp(
		`<\\s*(${BLOCKED_TAGS})\\b[^>]*>[\\s\\S]*?<\\s*/\\s*\\1\\s*>`,
		"gi",
	);
	const opener = new RegExp(`<\\s*(?:${BLOCKED_TAGS})\\b[^>]*>`, "gi");
	for (let pass = 0; pass < 4; pass++) {
		const next = current.replace(paired, "").replace(opener, "");
		if (next === current) break;
		current = next;
	}
	return current;
}

function filterAttrs(
	tag: string,
	raw: string,
): { attrs: string; hasRemoteImages: boolean } {
	const allowed = TAG_ATTRS[tag];
	let hasRemoteImages = false;
	const parts: string[] = [];
	const re = /([^\s=\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
	let match: RegExpExecArray | null;
	while ((match = re.exec(raw))) {
		const name = match[1].toLowerCase();
		if (name.startsWith("on") || name === "srcset" || name === "formaction") continue;
		const value = match[2] ?? match[3] ?? match[4] ?? "";
		const permitted = GLOBAL_ATTRS.has(name) || allowed?.has(name);
		if (!permitted) continue;

		if (name === "style") {
			const style = safeStyle(value);
			if (style) parts.push(`style="${escapeAttr(style)}"`);
			continue;
		}
		if (name === "href" && tag === "a") {
			const href = safeHref(value);
			if (href) {
				parts.push(`href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer"`);
			}
			continue;
		}
		if (name === "src" && tag === "img") {
			const kind = imageKind(value);
			if (kind === "embedded") {
				parts.push(`src="${escapeAttr(decodeUrl(value).trim())}"`);
			} else if (kind === "remote") {
				hasRemoteImages = true;
				const remote = value.trim().startsWith("//") ? `https:${value.trim()}` : value.trim();
				parts.push(`data-remote-src="${escapeAttr(remote)}"`);
			}
			continue;
		}
		if (name === "alt") {
			parts.push(`alt="${escapeAttr(value)}"`);
			continue;
		}
		if (value) parts.push(`${name}="${escapeAttr(value)}"`);
	}

	if (tag === "img" && !parts.some((part) => part.startsWith("alt="))) {
		parts.push(`alt=""`);
	}
	return { attrs: parts.length ? ` ${parts.join(" ")}` : "", hasRemoteImages };
}

/** Removes active content. Remote images are kept as data-remote-src until the reader opts in. */
export function sanitizeEmailHtml(html: string): SanitizedHtml {
	const stripped = stripBlocked(html);
	let hasRemoteImages = false;
	const cleaned = stripped.replace(
		/<\/?\s*([a-zA-Z0-9:-]+)([^>]*)>/g,
		(full, name: string, attrs: string) => {
			const tag = name.toLowerCase();
			if (!ALLOWED_TAGS.has(tag)) return "";
			if (full.startsWith("</")) return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
			const filtered = filterAttrs(tag, attrs);
			if (filtered.hasRemoteImages) hasRemoteImages = true;
			const selfClosing = VOID_TAGS.has(tag) || /\/>\s*$/.test(full);
			return selfClosing
				? `<${tag}${filtered.attrs}>`
				: `<${tag}${filtered.attrs}>`;
		},
	);
	return { html: cleaned.trim(), hasRemoteImages };
}

function quotedHtmlSlice(html: string): string | null {
	const patterns = [
		/<div\b[^>]*\bclass=["'][^"']*\bgmail_signature\b[^"']*["'][^>]*>[\s\S]*$/i,
		/<div\b[^>]*\bclass=["'][^"']*gmail_quote(?:_container)?\b[^"']*["'][^>]*>[\s\S]*$/i,
		/<div\b[^>]*\bid=["'](?:divRplyFwdMsg|appendonsend)["'][^>]*>[\s\S]*$/i,
		/<blockquote\b[\s\S]*$/i,
	];
	let best: { index: number; text: string } | null = null;
	for (const pattern of patterns) {
		const match = pattern.exec(html);
		if (!match || match.index === undefined) continue;
		if (!best || match.index < best.index) {
			best = { index: match.index, text: match[0] };
		}
	}
	const text = best?.text.trim();
	return text || null;
}

function visibleHtml(html: string): string {
	return stripQuotedHtml(html)
		.replace(
			/<div\b[^>]*\bclass=["'][^"']*\bgmail_signature\b[^"']*["'][^>]*>[\s\S]*$/i,
			"",
		)
		.replace(
			/<div\b[^>]*\bid=["'](?:divRplyFwdMsg|appendonsend)["'][^>]*>[\s\S]*$/i,
			"",
		)
		.trim();
}

export function splitEmailBodies(
	bodyText: string | null | undefined,
	bodyHtml: string | null | undefined,
): {
	text: string;
	quotedText: string | null;
	html: string | null;
	quotedHtml: string | null;
	hasRemoteImages: boolean;
} {
	const plain = bodyText ?? "";
	const mainText = getLatestMessage(plain);
	const quotedText = getQuotedPreviousMessage(plain);
	const text = mainText || quotedText || plain.trim();
	const hiddenQuote = mainText ? quotedText : null;

	const rawHtml = stripBlocked(bodyHtml?.trim() ?? "");
	if (!rawHtml) {
		return {
			text,
			quotedText: hiddenQuote,
			html: null,
			quotedHtml: null,
			hasRemoteImages: false,
		};
	}

	const visible = visibleHtml(rawHtml);
	const quotedRaw = quotedHtmlSlice(rawHtml);
	const useFull = !visible;
	const mainSanitized = sanitizeEmailHtml(useFull ? rawHtml : visible);
	const quotedSanitized =
		!useFull && quotedRaw ? sanitizeEmailHtml(quotedRaw) : null;

	return {
		text,
		quotedText: hiddenQuote,
		html: mainSanitized.html || null,
		quotedHtml: quotedSanitized?.html || null,
		hasRemoteImages:
			mainSanitized.hasRemoteImages || Boolean(quotedSanitized?.hasRemoteImages),
	};
}
