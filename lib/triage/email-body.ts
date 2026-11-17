const TRIAGE_BODY_LIMIT = 12_000;

const NAMED_ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
};

/** Readable text from an HTML email part, for triage and order matching. */
export function htmlToPlainText(html: string | null | undefined): string {
	if (!html?.trim()) return "";

	const text = html
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(p|div|tr|h[1-6]|li|blockquote|table)>/gi, "\n")
		.replace(/<li\b[^>]*>/gi, "\n- ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (entity, code: string) => {
			if (code[0] === "#") {
				const num =
					code[1] === "x" || code[1] === "X"
						? Number.parseInt(code.slice(2), 16)
						: Number.parseInt(code.slice(1), 10);
				return Number.isFinite(num) ? String.fromCodePoint(num) : entity;
			}
			return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
		})
		.replace(/[ \t]+\n/g, "\n")
		.replace(/[ \t]{2,}/g, " ")
		.replace(/\n{3,}/g, "\n\n")
		.trim();

	return text.slice(0, TRIAGE_BODY_LIMIT);
}

/**
 * Body the classifier and order matcher should read. Uses the plain part
 * when it already contains the HTML, and includes HTML text when the
 * message is HTML-only or the HTML part adds content the plain part lacks.
 */
export function emailBodyForTriage(
	bodyText: string | null | undefined,
	bodyHtml: string | null | undefined,
): string {
	const text = (bodyText ?? "").trim().slice(0, TRIAGE_BODY_LIMIT);
	const fromHtml = htmlToPlainText(bodyHtml);
	if (!fromHtml) return text;
	if (!text) return fromHtml;
	if (plainPartCoversHtml(text, fromHtml)) return text;
	const combined = `${text}\n\n${fromHtml}`;
	return combined.slice(0, TRIAGE_BODY_LIMIT);
}

function plainPartCoversHtml(plain: string, htmlText: string): boolean {
	const normalize = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
	const text = normalize(plain);
	const html = normalize(htmlText);
	if (!html) return true;
	if (text.includes(html)) return true;
	const sample = html.slice(0, Math.min(html.length, 240));
	return sample.length >= 40 && text.includes(sample);
}
