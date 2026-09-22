type HeaderRange = { start: number; end: number };

/**
 * Gmail often wraps the previous-message header so the clock time and
 * "wrote:" are on separate lines:
 *
 *   On Tue, Sep 15, 2026 at 1:33 PM Name <email@example.com>
 *   wrote:
 *
 * Returns the span of that header, including its trailing newline.
 */
export function findPreviousMessageHeader(body: string): HeaderRange | null {
	const breaks = [...body.matchAll(/\r?\n/g)];
	const lineStarts = [0, ...breaks.map((match) => match.index + match[0].length)];
	const lines = body.split(/\r?\n/);

	for (let i = 0; i < lines.length; i++) {
		if (!/^[ \t]*On /i.test(lines[i])) continue;

		const maxExtra = Math.min(2, lines.length - 1 - i);
		for (let extra = 0; extra <= maxExtra; extra++) {
			const wroteInLine = /wrote:/i.exec(lines[i + extra]);
			if (!wroteInLine || wroteInLine.index === undefined) continue;

			const chunk = lines.slice(i, i + extra + 1).join("\n");
			if (chunk.length > 600 || !/\d{1,2}:\d{2}/.test(chunk) || !/@/.test(chunk)) {
				continue;
			}

			let end = lineStarts[i + extra] + wroteInLine.index + wroteInLine[0].length;
			const trailingSpaces = /^[ \t]*/.exec(body.slice(end));
			if (trailingSpaces) end += trailingSpaces[0].length;

			const restOfLine = lines[i + extra]
				.slice(wroteInLine.index + wroteInLine[0].length)
				.trim();
			if (!restOfLine) {
				end = i + extra + 1 < lineStarts.length ? lineStarts[i + extra + 1] : body.length;
			}

			return { start: lineStarts[i], end };
		}
	}

	return null;
}

/** Drops previous-message "On <timestamp> … wrote:" lines from a plain-text body. */
export function omitPreviousMessageTimestamp(body: string): string {
	let current = body;
	for (let pass = 0; pass < 20; pass++) {
		const range = findPreviousMessageHeader(current);
		if (!range) break;
		current = current.slice(0, range.start) + current.slice(range.end);
	}

	if (current === body) return body;
	return current.replace(/(?:[ \t]*\r?\n){3,}/g, "\n\n").trim();
}

/**
 * Drops the quoted previous message from HTML, including the
 * "On <timestamp> … wrote:" line Gmail puts in `gmail_attr`.
 */
export function stripQuotedHtml(html: string): string {
	return html
		.replace(
			/<div\b[^>]*\bclass=["'][^"']*\bgmail_quote(?:_container)?\b[^"']*["'][^>]*>[\s\S]*$/i,
			"",
		)
		.replace(
			/<div\b[^>]*\bclass=["'][^"']*\bgmail_attr\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,
			"",
		)
		.replace(/<blockquote\b[\s\S]*$/i, "")
		.trim();
}
